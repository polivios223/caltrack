// One day: weight, calories burnt, Monday's waist, and the four meals.

import { daySummary, mealTotal } from "../calc.js";
import { addDays, fmtCm, fmtDate, fmtInt, fmtKg, mondayOf, parseKcal, parseScaled, weekdayIndex, WEEKDAYS } from "../format.js";
import { addMealItem, getDay, MEALS, setMeasure } from "../model.js";
import { openItemEditor } from "../sheets/editors.js";
import { openPicker } from "../sheets/picker.js";
import { dispatch, getState, undoAction } from "../store.js";
import { esc, icon, toast, undoRefused } from "../ui/dom.js";
import { UNDO } from "../ui/parts.js";

// How each typed measurement is read, stored and shown again.
const MEASURES = {
  weight: { label: "Weight", unit: "kg", mode: "decimal", parse: (text) => parseScaled(text, 100), show: fmtKg },
  burnt: { label: "Calories burnt", unit: "kcal", mode: "numeric", parse: parseKcal, show: fmtInt },
  waist: { label: "Waist", unit: "cm", mode: "decimal", parse: (text) => parseScaled(text, 10), show: fmtCm },
};

function measureField(field, value) {
  const spec = MEASURES[field];
  return `
    <label class="measure">
      <span class="measure__label">${spec.label}</span>
      <input class="measure__input num" data-field="${field}" inputmode="${spec.mode}" autocomplete="off" enterkeyhint="done" value="${value === null ? "" : spec.show(value)}" placeholder="Add">
      <span class="measure__unit">${spec.unit}</span>
    </label>`;
}

function summary(state, date) {
  const day = daySummary(state, date);
  // A figure that is not there yet is a dash, never a zero.
  const cell = (label, value, result = false) => `
    <div class="day-sum__cell${result ? " day-sum__result" : ""}">
      <span class="day-sum__label">${label}</span>
      <span class="day-sum__value num">${value === null ? "–" : `${fmtInt(value)} <small>kcal</small>`}</span>
    </div>`;
  return `${cell("Intake", day.intake)}${cell("Burnt", day.burnt)}${cell(day.deficit !== null && day.deficit < 0 ? "Surplus" : "Deficit", day.deficit === null ? null : Math.abs(day.deficit), true)}`;
}

function mealSection(meal, items) {
  const rows = items.map((item) => `
    <button class="item" data-action="edit-item" data-meal="${meal.key}" data-id="${esc(item.id)}">
      <span class="item__text"><span class="item__name">${esc(item.name)}</span>${item.detail ? `<span class="item__detail">${esc(item.detail)}</span>` : ""}</span>
      <span class="item__kcal num">${fmtInt(item.kcal)} kcal</span>
    </button>`).join("");
  return `
    <section class="meal">
      <header class="meal__head">
        <h2 class="meal__name"><span class="meal__glyph">${icon(meal.key, 24)}</span>${meal.label}</h2>
        <span class="meal__total num">${items.length ? `${fmtInt(mealTotal(items))} kcal` : ""}</span>
        <button class="add-btn" data-action="add-item" data-meal="${meal.key}" aria-label="Add to ${meal.label.toLowerCase()}">${icon("plus", 18)}<span>Add</span></button>
      </header>
      ${items.length ? `<div class="group">${rows}</div>` : '<p class="group group--empty">No entries</p>'}
    </section>`;
}

export function render({ nav }) {
  const state = getState();
  const day = getDay(state, nav.day);
  const isMonday = weekdayIndex(nav.day) === 0;
  return `
    <header class="page-head">
      <div class="page-head__text">
        <button class="link back-link" data-action="back">${icon("left", 16)}<span>Week</span></button>
        <h1 class="page-title">${WEEKDAYS[weekdayIndex(nav.day)]}</h1>
        <p class="page-sub">${fmtDate(nav.day)}</p>
      </div>
      <div class="page-head__nav">
        ${UNDO}
        <button class="icon-btn" data-action="prev-day" aria-label="Previous day">${icon("left")}</button>
        <button class="icon-btn" data-action="next-day" aria-label="Next day">${icon("right")}</button>
      </div>
    </header>

    <div class="measures">
      ${measureField("weight", day.weight)}
      ${measureField("burnt", day.burnt)}
      ${isMonday || day.waist !== null ? measureField("waist", day.waist) : ""}
    </div>

    <div class="day-sum" id="day-sum">${summary(state, nav.day)}</div>

    ${MEALS.map((meal) => mealSection(meal, day.meals[meal.key])).join("")}`;
}

function goToDay(date, ctx, direction) {
  ctx.go({ day: date, monday: mondayOf(date) }, direction);
}

export const actions = {
  // Stepping back out: the week settles around this day's cell.
  back: (_el, { go }) => go({ day: null }, "zoom-out"),
  "prev-day": (_el, ctx) => goToDay(addDays(ctx.nav.day, -1), ctx, "prev"),
  "next-day": (_el, ctx) => goToDay(addDays(ctx.nav.day, 1), ctx, "next"),
  "add-item": (el, { nav }) => {
    const meal = MEALS.find((entry) => entry.key === el.dataset.meal);
    openPicker({
      title: `Add to ${meal.label.toLowerCase()}`,
      mode: "meal",
      meal: meal.key,
      total: () => mealTotal(getDay(getState(), nav.day).meals[meal.key]),
      onPick: (item) => {
        const result = dispatch((state) => addMealItem(state, nav.day, meal.key, item));
        if (result.ok) toast(`Added ${fmtInt(item.kcal)} kcal`, { action: undoAction(undoRefused) });
        return result;
      },
    });
  },
  "edit-item": (el, { nav }) => {
    const item = getDay(getState(), nav.day).meals[el.dataset.meal].find((entry) => entry.id === el.dataset.id);
    if (item) openItemEditor({ date: nav.day, meal: el.dataset.meal, item });
  },
};

/**
 * A measurement is saved when its field loses focus. The save is quiet and only
 * the totals are redrawn: replacing the fields would close the iPhone keyboard
 * just as the next field is tapped.
 */
export function onChange(target, { nav, viewEl }) {
  const field = target.dataset.field;
  if (!field) return;
  const spec = MEASURES[field];
  const text = target.value.trim();
  const value = text === "" ? null : spec.parse(text);
  const previous = getDay(getState(), nav.day)[field];
  const restore = () => {
    target.value = previous === null ? "" : spec.show(previous);
  };
  if (text !== "" && value === null) {
    restore();
    toast(`${spec.label}: type a number, for example ${field === "burnt" ? "2.600" : field === "weight" ? "82,4" : "84,5"}.`, { tone: "error" });
    return;
  }
  if (value === previous) {
    restore();
    return;
  }
  const result = dispatch((state) => setMeasure(state, nav.day, field, value), { quiet: true });
  if (!result.ok) {
    restore();
    toast(result.message, { tone: "error" });
    return;
  }
  target.value = value === null ? "" : spec.show(value);
  viewEl.querySelector("#day-sum").innerHTML = summary(getState(), nav.day);
  confirmSaved(target.closest(".measure"));
}

/** A brief, neutral sign that the measurement was stored: its outline answers once. */
function confirmSaved(row) {
  if (!row) return;
  row.classList.remove("is-saved");
  void row.offsetWidth; // lets the same field confirm twice in a row
  row.classList.add("is-saved");
  row.addEventListener("animationend", () => row.classList.remove("is-saved"), { once: true });
}

export function onSwipe(direction, ctx) {
  actions[direction === "next" ? "next-day" : "prev-day"](null, ctx);
}
