// The week page: seven day cells laid out like the paper tracker, with the
// waist and the week's total deficit at the top. Tapping a day opens it.

import { programWeek, weekSummary } from "../calc.js";
import { addDays, fmtCm, fmtDayMonth, fmtInt, fmtKg, fmtSigned, fmtWeekRange, mondayOf, todayISO, WEEKDAYS } from "../format.js";
import { openProgramEditor } from "../sheets/editors.js";
import { getState } from "../store.js";
import { esc, icon } from "../ui/dom.js";
import { deficitMark, mark, UNDO } from "../ui/parts.js";
import { yearOfWeek } from "./year.js";

function dayCell(day, index, today) {
  const blank = (value) => (value === null ? "" : fmtInt(value));
  return `
    <button class="day${day.date === today ? " is-today" : ""}" data-action="open-day" data-id="${day.date}">
      <span class="day__head"><span class="day__name">${day.date === today ? "Today" : WEEKDAYS[index]}</span><span class="day__date num">${fmtDayMonth(day.date)}</span></span>
      <span class="day__kg${day.weight === null ? " is-empty" : ""}"><span class="num">${day.weight === null ? "" : fmtKg(day.weight)}</span> kg</span>
      <span class="day__row"><span>Intake</span><span class="num">${blank(day.intake)}</span></span>
      <span class="day__row"><span>Burnt</span><span class="num">${blank(day.burnt)}</span></span>
      ${deficitMark(day.deficit)}
    </button>`;
}

function weekCell(week) {
  const change = week.weightChange === null ? ""
    : `<span class="day__row"><span>Since last week</span><span class="num">${fmtSigned(fmtKg(week.weightChange), week.weightChange)}</span></span>`;
  return `
    <div class="day day--week">
      <span class="day__head"><span class="day__name">This week</span></span>
      <span class="day__kg${week.avgWeight === null ? " is-empty" : ""}"><span class="num">${week.avgWeight === null ? "" : fmtKg(week.avgWeight)}</span> kg average</span>
      ${change}
      <span class="day__row"><span>Days counted</span><span class="num">${week.daysCounted} of 7</span></span>
    </div>`;
}

export function render({ nav }) {
  const state = getState();
  const today = todayISO();
  const week = weekSummary(state, nav.monday);
  const numbered = programWeek(state, nav.monday);
  const isThisWeek = nav.monday === mondayOf(today);
  const title = numbered ? `Week ${numbered.week} of ${numbered.program.weeks}` : (isThisWeek ? "This week" : "Week");
  const sub = numbered ? `${esc(numbered.program.name)}, ${fmtWeekRange(nav.monday)}` : fmtWeekRange(nav.monday);
  const waistDue = week.waist === null && nav.monday <= today;

  return `
    <header class="page-head">
      <div class="page-head__text">
        <button class="link back-link" data-action="open-year" aria-label="Show all the weeks of ${yearOfWeek(nav.monday)}">${icon("left", 16)}<span class="num">${yearOfWeek(nav.monday)}</span></button>
        <h1 class="page-title">${title}</h1>
        <p class="page-sub">${sub}</p>
      </div>
      <div class="page-head__nav">
        ${UNDO}
        <button class="icon-btn" data-action="prev-week" aria-label="Previous week">${icon("left")}</button>
        <button class="icon-btn" data-action="next-week" aria-label="Next week">${icon("right")}</button>
      </div>
    </header>
    ${isThisWeek ? "" : '<button class="link page-link" data-action="this-week">Back to this week</button>'}
    ${state.programs.length ? "" : '<button class="link page-link" data-action="new-program">Set a start date to number your weeks</button>'}

    <div class="week-top">
      <button class="waist${waistDue ? " is-due" : ""}" data-action="open-day" data-id="${nav.monday}">
        <span class="waist__label">Waist</span>
        <span class="waist__value">${week.waist === null ? (waistDue ? "Add Monday's measure" : "") : `<span class="num">${fmtCm(week.waist)}</span> cm`}</span>
      </button>
      <div class="week-total">
        ${mark("total", "Total deficit", "")}
        ${mark("figure", "", week.totalDeficit === null ? null : fmtInt(week.totalDeficit), { large: true })}
      </div>
    </div>

    <div class="week-grid">
      ${week.days.map((day, index) => dayCell(day, index, today)).join("")}
      ${weekCell(week)}
    </div>`;
}

export const actions = {
  "open-day": (el, { go }) => go({ day: el.dataset.id }),
  "prev-week": (_el, { nav, go }) => go({ monday: addDays(nav.monday, -7) }, "prev"),
  "next-week": (_el, { nav, go }) => go({ monday: addDays(nav.monday, 7) }, "next"),
  "this-week": (_el, { nav, go }) => {
    const monday = mondayOf(todayISO());
    go({ monday }, monday > nav.monday ? "next" : "prev");
  },
  "new-program": () => openProgramEditor(null),
  "open-year": (_el, { nav, go }) => go({ year: yearOfWeek(nav.monday) }),
};

/** Pinching the week together zooms out to the year, as in a calendar. */
export function onPinch(direction, ctx) {
  if (direction === "in") actions["open-year"](null, ctx);
}

export function onSwipe(direction, ctx) {
  actions[direction === "next" ? "next-week" : "prev-week"](null, ctx);
}
