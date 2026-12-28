// Entry point: decides which screen is showing, draws it, and routes taps to it.

import { mondayOf, todayISO } from "./format.js";
import { canUndo, getState, hasData, load, onSaved, subscribe, undo } from "./store.js";
import { openProgress } from "./sheets/progress-sheet.js";
import { getSyncInfo, initSync, onSyncChange } from "./sync/engine.js";
import { clearToast, toast } from "./ui/dom.js";
import { isSheetOpen, refreshSheetHead } from "./ui/sheet.js";
import { centreOf, play, snapshot } from "./ui/zoom.js";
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
    const zooming = direction === "zoom-in" || direction === "zoom-out";
    const picture = zooming ? snapshot(viewEl) : null;
    viewEl.style.transform = "";
    nav = { ...nav, ...patch };
    const changed = activeView() !== before;
    if (changed) before.leave?.();
    // Draw and place the new screen at rest first; only then set it moving.
    render();
    if (changed && !activeView().placesItself) window.scrollTo(0, 0);
    // Moving to another screen without a direction fades it in.
    arrive(direction ?? (changed ? "fade" : null), origin, leftDay, picture);
  },
  rerender: () => render(),
};

function render() {
  const view = activeView();
  viewEl.className = "view";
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

/**
 * Sets the freshly drawn screen moving. A zoom is pointed at a place on the glass: the spot
 * that was tapped, or else what the new screen holds of the thing just left (the week's
 * row in the year, the day's cell in the week). The copy of the old screen shrinks into
 * that place or grows out of it.
 */
function arrive(direction, origin, leftDay, picture) {
  if (!direction) return;
  const box = viewEl.getBoundingClientRect(); // also lets the same motion play twice in a row
  if (direction === "zoom-in" || direction === "zoom-out") {
    const landed = viewEl.querySelector("[data-origin]") ?? (leftDay ? viewEl.querySelector(`.day[data-id="${leftDay}"]`) : null);
    const aim = origin ?? (landed ? centreOf(landed) : null) ?? { x: innerWidth / 2, y: innerHeight / 2 };
    const point = { x: Math.min(Math.max(aim.x, 0), innerWidth), y: Math.min(Math.max(aim.y, 0), innerHeight) };
    viewEl.style.transformOrigin = `${Math.round(point.x - box.left)}px ${Math.round(point.y - box.top)}px`;
    play(picture, direction, point, viewEl);
  } else {
    viewEl.style.transformOrigin = "";
  }
  viewEl.classList.add(`view--${direction}`);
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
  if (again && !activeView().placesItself) window.scrollTo({ top: 0, behavior: "smooth" });
});

// A sideways swipe turns the page on screens that have a next and a previous.
// Two fingers moved together zoom out on screens that have a wider view: the screen
// follows the fingers, and goes once they have closed by a quarter.
const PINCH_AT = 0.75;
let swipe = null;
let pinch = null;
const spread = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

/** Lets a squeezed screen spring back when the pinch is given up. */
function settle() {
  if (!viewEl.style.transform) return;
  viewEl.classList.add("is-settling");
  viewEl.style.transform = "";
  setTimeout(() => viewEl.classList.remove("is-settling"), 220);
}

viewEl.addEventListener("touchstart", (event) => {
  pinch = event.touches.length === 2 && activeView().onPinch ? { from: spread(event.touches) } : null;
  if (pinch) {
    const [a, b] = event.touches;
    const box = viewEl.getBoundingClientRect();
    viewEl.style.transformOrigin = `${Math.round((a.clientX + b.clientX) / 2 - box.left)}px ${Math.round((a.clientY + b.clientY) / 2 - box.top)}px`;
  }
  const touch = event.touches.length === 1 ? event.touches[0] : null;
  swipe = touch && !event.target.closest("input, .chart") ? { x: touch.clientX, y: touch.clientY } : null;
}, { passive: true });
viewEl.addEventListener("touchmove", (event) => {
  if (!pinch || event.touches.length !== 2 || !(pinch.from > 0)) return;
  const ratio = spread(event.touches) / pinch.from;
  if (ratio < PINCH_AT) {
    pinch = null;
    swipe = null;
    activeView().onPinch?.("in", ctx);
    return;
  }
  viewEl.style.transform = ratio < 1 ? `scale(${ratio.toFixed(3)})` : "";
}, { passive: true });
viewEl.addEventListener("touchcancel", () => {
  pinch = null;
  swipe = null;
  settle();
}, { passive: true });
viewEl.addEventListener("touchend", (event) => {
  if (pinch) {
    if (event.touches.length < 2) {
      pinch = null;
      settle();
    }
    swipe = null;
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
