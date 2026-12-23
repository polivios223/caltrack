// Entry point: decides which screen is showing, draws it, and routes taps to it.

import { mondayOf, todayISO } from "./format.js";
import { canUndo, getState, hasData, load, onSaved, subscribe, undo } from "./store.js";
import { openProgress } from "./sheets/progress-sheet.js";
import { getSyncInfo, initSync, onSyncChange } from "./sync/engine.js";
import { clearToast, toast } from "./ui/dom.js";
import { isSheetOpen, refreshSheetHead } from "./ui/sheet.js";
import * as day from "./views/day.js";
import * as food from "./views/food.js";
import * as settings from "./views/settings.js";
import * as trends from "./views/trends.js";
import * as week from "./views/week.js";
import * as welcome from "./views/welcome.js";
import * as year from "./views/year.js";

const TABS = { week, trends, food, settings };

const viewEl = document.getElementById("view");
const tabbar = document.getElementById("tabbar");

// Where the user is. On the Week tab, `day` is set while a single day is open
// and `year` while the tab is zoomed out to a whole year.
const home = () => ({ tab: "week", monday: mondayOf(todayISO()), day: null, year: null });
let nav = home();

function activeView() {
  if (!hasData()) return welcome;
  if (nav.tab === "week" && nav.day) return day;
  if (nav.tab === "week" && nav.year) return year;
  return TABS[nav.tab];
}

const ctx = {
  get nav() {
    return nav;
  },
  viewEl,
  /**
   * Moves to another place. `direction` says how the new screen arrives: "next" or "prev"
   * slide it that way, "zoom-in" grows it out of the thing that was tapped and "zoom-out"
   * settles it back. `from` is that thing, an element of the screen being left.
   */
  go(patch, direction = null, from = null) {
    // A field still being typed in must be saved now, while the screen still shows the day
    // it belongs to. Save it directly: not every browser sends "change" when a field is removed.
    const typing = document.activeElement;
    if (viewEl.contains(typing)) {
      activeView().onChange?.(typing, ctx);
      typing.blur();
    }
    const before = activeView();
    const origin = from ? centreOf(from) : null;
    const leftDay = nav.day;
    nav = { ...nav, ...patch };
    // Moving to another screen without a direction fades it in.
    render(direction ?? (activeView() !== before ? "fade" : null));
    if (activeView() !== before && !activeView().placesItself) window.scrollTo(0, 0);
    if (direction === "zoom-in" || direction === "zoom-out") placeOrigin(origin, leftDay);
  },
  rerender: () => render(),
};

function render(direction = null) {
  const view = activeView();
  viewEl.className = `view${direction ? ` view--${direction}` : ""}`;
  viewEl.innerHTML = view.render(ctx);
  tabbar.hidden = !hasData();
  for (const tab of tabbar.querySelectorAll("[data-tab]")) {
    const on = tab.dataset.tab === nav.tab;
    tab.classList.toggle("is-on", on);
    if (on) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  paintUndo();
  view.mount?.(viewEl, ctx);
}

/** Where an element's centre is on the screen. */
function centreOf(el) {
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Points a zoom at a place on the screen: the spot that was tapped, or else what the new
 * screen holds of the thing just left (the week's row in the year, the day's cell in
 * the week). Set through the
 * style object, which the content policy allows; a style attribute in markup it would not.
 */
function placeOrigin(origin, leftDay) {
  const landed = viewEl.querySelector("[data-origin]") ?? (leftDay ? viewEl.querySelector(`.day[data-id="${leftDay}"]`) : null);
  // Measure the screen at rest: with the zoom already running, every box is scaled.
  viewEl.style.animation = "none";
  const point = origin ?? (landed ? centreOf(landed) : null);
  const box = viewEl.getBoundingClientRect();
  viewEl.style.transformOrigin = point ? `${Math.round(point.x - box.left)}px ${Math.round(point.y - box.top)}px` : "";
  viewEl.style.animation = "";
}

/** The Undo button shows only while there is a change from this visit to take back. */
function paintUndo() {
  for (const button of viewEl.querySelectorAll(".undo-btn")) button.hidden = !canUndo();
}

viewEl.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target || target.disabled) return;
  if (target.dataset.action === "undo") {
    if (undo()) toast("Undone");
    return;
  }
  activeView().actions?.[target.dataset.action]?.(target, ctx);
});

viewEl.addEventListener("change", (event) => activeView().onChange?.(event.target, ctx));
// Typing in a field that filters the screen as it goes, such as the food search.
viewEl.addEventListener("input", (event) => activeView().onInput?.(event.target, ctx));

// "Done" on the iPhone keyboard sends Enter: leave the field, which saves it.
viewEl.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target.tagName === "INPUT") event.target.blur();
});

tabbar.addEventListener("click", (event) => {
  if (event.target.closest("[data-open='progress']")) {
    clearToast();
    openProgress();
    return;
  }
  const tab = event.target.closest("[data-tab]");
  if (!tab) return;
  const again = tab.dataset.tab === nav.tab;
  // Tapping Week while a day is open, or while on another week, returns to this week.
  if (tab.dataset.tab === "week" && again) ctx.go({ day: null, year: null, monday: nav.day ? nav.monday : mondayOf(todayISO()) }, nav.day ? "zoom-out" : null);
  else ctx.go({ tab: tab.dataset.tab });
  if (again) window.scrollTo({ top: 0, behavior: "smooth" });
});

// A sideways swipe turns the page on screens that have a next and a previous.
// Two fingers moved together zoom out on screens that have a wider view.
let swipe = null;
let pinch = null;
const spread = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
viewEl.addEventListener("touchstart", (event) => {
  pinch = event.touches.length === 2 ? { from: spread(event.touches), to: null } : null;
  const touch = event.touches.length === 1 ? event.touches[0] : null;
  swipe = touch && !event.target.closest("input, .chart") ? { x: touch.clientX, y: touch.clientY } : null;
}, { passive: true });
viewEl.addEventListener("touchmove", (event) => {
  if (pinch && event.touches.length === 2) pinch.to = spread(event.touches);
}, { passive: true });
viewEl.addEventListener("touchend", (event) => {
  if (pinch) {
    const { from, to } = pinch;
    pinch = null;
    swipe = null;
    if (to !== null && from > 0 && to / from < 0.75) activeView().onPinch?.("in", ctx);
    return;
  }
  if (!swipe) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - swipe.x;
  const dy = touch.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
  activeView().onSwipe?.(dx < 0 ? "next" : "prev", ctx);
}, { passive: true });

load();
subscribe(() => {
  if (!getState()) nav = home();
  render();
  // Only the running total: redrawing the whole sheet would wipe what is typed in it.
  if (isSheetOpen()) refreshSheetHead();
});
// A measurement typed on the day page is saved without a redraw, so the button is told separately.
onSaved(paintUndo);
render();

// Sync status lives on the Settings screen; a dot on its tab says when sync needs attention.
function paintSync() {
  const info = getSyncInfo();
  tabbar.querySelector('[data-tab="settings"]').classList.toggle("needs-attention", info.connected && info.phase === "error");
}
onSyncChange(() => {
  paintSync();
  if (nav.tab === "settings" && hasData() && !isSheetOpen()) render();
});
initSync();
paintSync();

// Left open overnight, the app must not go on showing yesterday as today.
let shownToday = todayISO();
document.addEventListener("visibilitychange", () => {
  const today = todayISO();
  if (document.hidden || today === shownToday) return;
  const wasThisWeek = nav.monday === mondayOf(shownToday);
  shownToday = today;
  if (isSheetOpen() || viewEl.contains(document.activeElement)) return;
  if (wasThisWeek && !nav.day) nav = { ...nav, monday: mondayOf(today) };
  render();
});

// Offline support. Skipped on a development address so edits show up at once.
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
if ("serviceWorker" in navigator && !local) {
  navigator.serviceWorker.register("sw.js").catch((error) => console.warn("Offline support could not start", error));
}
