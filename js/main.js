// Entry point: decides which screen is showing, draws it, and routes taps to it.

import { mondayOf, todayISO } from "./format.js";
import { getState, hasData, load, subscribe } from "./store.js";
import { getSyncInfo, initSync, onSyncChange } from "./sync/engine.js";
import { isSheetOpen, refreshSheetHead } from "./ui/sheet.js";
import * as day from "./views/day.js";
import * as food from "./views/food.js";
import * as settings from "./views/settings.js";
import * as trends from "./views/trends.js";
import * as week from "./views/week.js";
import * as welcome from "./views/welcome.js";

const TABS = { week, trends, food, settings };

const viewEl = document.getElementById("view");
const tabbar = document.getElementById("tabbar");

// Where the user is. `day` is set while a single day is open on the Week tab.
let nav = { tab: "week", monday: mondayOf(todayISO()), day: null };

function activeView() {
  if (!hasData()) return welcome;
  if (nav.tab === "week" && nav.day) return day;
  return TABS[nav.tab];
}

const ctx = {
  get nav() {
    return nav;
  },
  viewEl,
  /** Moves to another place. `direction` ("next" or "prev") slides the page that way. */
  go(patch, direction = null) {
    // A field still being typed in must be saved now, while the screen still shows the day
    // it belongs to. Save it directly: not every browser sends "change" when a field is removed.
    const typing = document.activeElement;
    if (viewEl.contains(typing)) {
      activeView().onChange?.(typing, ctx);
      typing.blur();
    }
    const before = activeView();
    nav = { ...nav, ...patch };
    render(direction);
    if (activeView() !== before) window.scrollTo(0, 0);
  },
  rerender: () => render(),
};

function render(direction = null) {
  const view = activeView();
  viewEl.className = `view${direction ? ` view--${direction}` : ""}`;
  viewEl.innerHTML = view.render(ctx);
  view.mount?.(viewEl, ctx);
  tabbar.hidden = !hasData();
  for (const tab of tabbar.querySelectorAll("[data-tab]")) {
    const on = tab.dataset.tab === nav.tab;
    tab.classList.toggle("is-on", on);
    if (on) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
}

viewEl.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target || target.disabled) return;
  activeView().actions?.[target.dataset.action]?.(target, ctx);
});

viewEl.addEventListener("change", (event) => activeView().onChange?.(event.target, ctx));

// "Done" on the iPhone keyboard sends Enter: leave the field, which saves it.
viewEl.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target.tagName === "INPUT") event.target.blur();
});

tabbar.addEventListener("click", (event) => {
  const tab = event.target.closest("[data-tab]");
  if (!tab) return;
  const again = tab.dataset.tab === nav.tab;
  // Tapping Week while a day is open, or while on another week, returns to this week.
  if (tab.dataset.tab === "week" && again) ctx.go({ day: null, monday: nav.day ? nav.monday : mondayOf(todayISO()) });
  else ctx.go({ tab: tab.dataset.tab });
  if (again) window.scrollTo({ top: 0, behavior: "smooth" });
});

// A sideways swipe turns the page on screens that have a next and a previous.
let swipe = null;
viewEl.addEventListener("touchstart", (event) => {
  const touch = event.touches.length === 1 ? event.touches[0] : null;
  swipe = touch && !event.target.closest("input, .chart") ? { x: touch.clientX, y: touch.clientY } : null;
}, { passive: true });
viewEl.addEventListener("touchend", (event) => {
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
  if (!getState()) nav = { tab: "week", monday: mondayOf(todayISO()), day: null };
  render();
  // Only the running total: redrawing the whole sheet would wipe what is typed in it.
  if (isSheetOpen()) refreshSheetHead();
});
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
