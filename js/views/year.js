// The year, zoomed out from the week page: every week of every month laid out
// like a wall calendar, with each day's result marked and each week's total
// beside it. Tapping a week opens it.

import { programWeek, weekSummary, yearMonths } from "../calc.js";
import { addDays, fmtInt, fmtWeekRange, MONTHS_LONG, mondayOf, todayISO } from "../format.js";
import { getState } from "../store.js";
import { icon } from "../ui/dom.js";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

/** The year a week is filed under: the one that holds most of its days. */
export const yearOfWeek = (monday) => Number(addDays(monday, 3).slice(0, 4));

function dayCell(day, month, today) {
  if (day.date < month.first || day.date > month.last) return '<span class="yday"></span>';
  const logged = day.weight !== null || day.intake !== null || day.burnt !== null;
  const tone = day.deficit === null ? (logged ? " yday--logged" : "") : (day.deficit < 0 ? " yday--surplus" : " yday--deficit");
  return `<span class="yday${tone}${day.date === today ? " is-today" : ""}"><span class="num">${Number(day.date.slice(8))}</span></span>`;
}

function weekRow(week, month, numbered, selected, today) {
  const total = week.totalDeficit === null ? "" : fmtInt(week.totalDeficit);
  const result = week.totalDeficit === null ? "" : (week.totalDeficit < 0 ? `, surplus of ${fmtInt(-week.totalDeficit)} kcal` : `, deficit of ${total} kcal`);
  const said = `Week of ${fmtWeekRange(week.monday)}${numbered ? `, week ${numbered.week} of the program` : ""}${result}`;
  return `
    <button class="yweek${week.monday === selected ? " is-selected" : ""}" data-action="open-week" data-id="${week.monday}" aria-label="${said}"${week.monday === selected ? " data-origin" : ""}>
      <span class="yweek__no num">${numbered ? numbered.week : ""}</span>
      ${week.days.map((day) => dayCell(day, month, today)).join("")}
      <span class="yweek__total num">${total}</span>
    </button>`;
}

export function render({ nav }) {
  const state = getState();
  const today = todayISO();
  const summaries = new Map();
  const summary = (monday) => {
    if (!summaries.has(monday)) summaries.set(monday, weekSummary(state, monday));
    return summaries.get(monday);
  };
  const months = yearMonths(nav.year).map((month) => `
    <section class="ymonth">
      <h2 class="ymonth__name">${MONTHS_LONG[month.month]}</h2>
      ${month.mondays.map((monday) => weekRow(summary(monday), month, programWeek(state, monday), nav.monday, today)).join("")}
    </section>`).join("");

  return `
    <header class="page-head">
      <div class="page-head__text">
        <h1 class="page-title page-title--year">${nav.year}</h1>
        <p class="page-sub">Tap a week to open it</p>
      </div>
      <div class="page-head__nav">
        <button class="icon-btn" data-action="prev-year" aria-label="Previous year">${icon("left")}</button>
        <button class="icon-btn" data-action="next-year" aria-label="Next year">${icon("right")}</button>
      </div>
    </header>
    <p class="ykey">
      <span class="ykey__item"><span class="yday yday--deficit"></span>Deficit</span>
      <span class="ykey__item"><span class="yday yday--surplus"></span>Surplus</span>
      <span class="ykey__item"><span class="yday yday--logged"></span>Partly logged</span>
    </p>
    <p class="hint hint--flush">The last column is each week's deficit in kcal. A minus is a surplus.</p>
    <div class="ybar">
      <button class="year-back" data-action="this-week">This week</button>
      <div class="yhead" aria-hidden="true">
        <span>Wk</span>${DAY_LETTERS.map((letter) => `<span>${letter}</span>`).join("")}<span class="yhead__total">Deficit</span>
      </div>
    </div>
    ${months}`;
}

export const actions = {
  // The week grows out of the row that was tapped.
  "open-week": (el, { go }) => go({ year: null, monday: el.dataset.id }, "zoom-in", el),
  // Back to today's week, through the same door as tapping its row.
  "this-week": (_el, { go }) => go({ year: null, monday: mondayOf(todayISO()) }, "zoom-in"),
  "prev-year": (_el, { nav, go }) => go({ year: nav.year - 1 }, "prev"),
  "next-year": (_el, { nav, go }) => go({ year: nav.year + 1 }, "next"),
};

export function onSwipe(direction, ctx) {
  actions[direction === "next" ? "next-year" : "prev-year"](null, ctx);
}

/** Starts on the week the user came from, or on today, when it is in this year. */
export function mount(viewEl, { nav }) {
  const target = viewEl.querySelector(".yweek.is-selected")
    ?? viewEl.querySelector(`.yweek[data-id="${mondayOf(todayISO())}"]`);
  if (target && yearOfWeek(target.dataset.id) === nav.year) target.scrollIntoView({ block: "center" });
  else window.scrollTo(0, 0);
}

// This screen chooses its own scroll position when it opens.
export const placesItself = true;
