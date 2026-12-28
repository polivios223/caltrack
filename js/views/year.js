// The calendar, zoomed out from the week page: every week of every month laid out
// like a wall calendar, with each day's result marked and each week's total
// beside it. One year runs into the next, and more are added as the page is
// scrolled toward either end. Tapping a week opens it.

import { programWeek, weekSummary, yearMonths } from "../calc.js";
import { addDays, fmtInt, fmtWeekRange, MONTHS_LONG, mondayOf, todayISO } from "../format.js";
import { getState } from "../store.js";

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

// The years drawn so far, and whether the page has been put on its week yet. Both last
// only while the calendar is showing: a redraw (after a sync, say) keeps the place.
let span = null;
let placed = false;
let selected = null;
let listening = false;
let queued = false;

// How close to an end of the page the next year is added.
const EDGE = 1400;

const KEY = `
  <p class="ykey">
    <span class="ykey__item"><span class="yday yday--deficit"></span>Deficit</span>
    <span class="ykey__item"><span class="yday yday--surplus"></span>Surplus</span>
    <span class="ykey__item"><span class="yday yday--logged"></span>Partly logged</span>
  </p>
  <p class="hint hint--flush">The last column is each week's deficit in kcal. A minus is a surplus.</p>`;

function yearSection(year) {
  const state = getState();
  const today = todayISO();
  const summaries = new Map();
  const summary = (monday) => {
    if (!summaries.has(monday)) summaries.set(monday, weekSummary(state, monday));
    return summaries.get(monday);
  };
  const months = yearMonths(year).map((month) => `
    <section class="ymonth">
      <h3 class="ymonth__name">${MONTHS_LONG[month.month]}</h3>
      ${month.mondays.map((monday) => weekRow(summary(monday), month, programWeek(state, monday), selected, today)).join("")}
    </section>`).join("");
  return `
    <section class="yyear" data-year="${year}">
      <h2 class="yyear__title num">${year}</h2>
      ${KEY}
      ${months}
    </section>`;
}

const yearsOf = ({ first, last }) => Array.from({ length: last - first + 1 }, (_, index) => first + index);

export function render({ nav }) {
  selected = nav.monday;
  // Start with the year before and the year after, and this year whatever was opened.
  const thisYear = yearOfWeek(mondayOf(todayISO()));
  if (!span) span = { first: Math.min(nav.year, thisYear) - 1, last: Math.max(nav.year, thisYear) + 1 };
  return `
    <div class="ybar">
      <div class="ybar__top">
        <h1 class="ybar__year num">${nav.year}</h1>
        <button class="year-back" data-action="this-week">This week</button>
      </div>
      <div class="yhead" aria-hidden="true">
        <span>Wk</span>${DAY_LETTERS.map((letter) => `<span>${letter}</span>`).join("")}<span class="yhead__total">Deficit</span>
      </div>
    </div>
    <div class="ycal">${yearsOf(span).map(yearSection).join("")}</div>`;
}

export const actions = {
  // The week grows out of the row that was tapped.
  "open-week": (el, { go }) => go({ year: null, monday: el.dataset.id }, "zoom-in", el),
  // Back to today's week, through the same door as tapping its row.
  "this-week": (_el, { go }) => go({ year: null, monday: mondayOf(todayISO()) }, "zoom-in"),
};

/** Writes the year now under the bar into the bar. */
function nameYear() {
  const label = document.querySelector(".ybar__year");
  const bar = document.querySelector(".ybar");
  if (!label || !bar) return;
  const line = bar.getBoundingClientRect().bottom + 1;
  const years = [...document.querySelectorAll(".yyear")];
  const under = years.filter((year) => year.getBoundingClientRect().top <= line).pop() ?? years[0];
  if (under && label.textContent !== under.dataset.year) label.textContent = under.dataset.year;
}

/** Adds the next year below, or the one before above, when the page nears that end. */
function extend(calendar) {
  if (scrollY + innerHeight > document.documentElement.scrollHeight - EDGE) {
    span = { ...span, last: span.last + 1 };
    calendar.insertAdjacentHTML("beforeend", yearSection(span.last));
  }
  if (scrollY < EDGE) {
    const before = calendar.offsetHeight;
    span = { ...span, first: span.first - 1 };
    calendar.insertAdjacentHTML("afterbegin", yearSection(span.first));
    // What was on screen must stay where it is.
    window.scrollBy(0, calendar.offsetHeight - before);
  }
}

function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const calendar = document.querySelector(".ycal");
    if (!calendar) return;
    extend(calendar);
    nameYear();
  });
}

/** Starts on the week the user came from, or on today. */
export function mount(viewEl) {
  if (!placed) {
    const target = viewEl.querySelector(".yweek.is-selected")
      ?? viewEl.querySelector(`.yweek[data-id="${mondayOf(todayISO())}"]`);
    if (target) target.scrollIntoView({ block: "center" });
    else window.scrollTo(0, 0);
    placed = true;
  }
  nameYear();
  if (!listening) {
    window.addEventListener("scroll", onScroll, { passive: true });
    listening = true;
  }
}

/** The calendar is being left: forget how far it had grown. */
export function leave() {
  window.removeEventListener("scroll", onScroll);
  listening = false;
  span = null;
  placed = false;
}

// This screen chooses its own scroll position when it opens.
export const placesItself = true;
