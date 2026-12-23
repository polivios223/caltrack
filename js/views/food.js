// The food list, sorted onto its shelves, and the options saved for each meal.
// Both fold away, so the page stays short however long the lists get.

import { foodGroups, searchByName } from "../calc.js";
import { fmtInt } from "../format.js";
import { MEALS } from "../model.js";
import { openFoodEditor } from "../sheets/editors.js";
import { openOptionEditor } from "../sheets/option-editor.js";
import { perLabel } from "../sheets/picker.js";
import { getPref, getState, setPref } from "../store.js";
import { esc, icon } from "../ui/dom.js";
import { accordion, segmented, toggleAccordion, UNDO } from "../ui/parts.js";

const TABS = [{ value: "foods", label: "Foods" }, { value: "options", label: "Meal options" }];

// Which sections are unfolded, kept while the app stays open. Meals start unfolded, shelves folded.
const openShelves = new Set();
const openMeals = new Set(MEALS.map((meal) => meal.key));

function foodsList(state) {
  if (!state.foods.length) return '<p class="empty">No foods yet. Add the ones you eat often, with their calories, and logging a meal becomes two taps.</p>';
  return foodGroups(state.foods).map((group) => accordion({
    key: group.category,
    title: group.category,
    meta: String(group.foods.length),
    open: openShelves.has(group.category),
    body: group.foods.map((food) => `
      <button class="item" data-action="edit-food" data-id="${esc(food.id)}">
        <span class="item__text"><span class="item__name">${esc(food.name)}</span></span>
        <span class="item__kcal item__kcal--note num">${esc(perLabel(food))}</span>
      </button>`).join(""),
  })).join("");
}

function optionsList(state) {
  return MEALS.map((meal) => {
    const options = searchByName(state.options.filter((option) => option.meal === meal.key), "");
    return accordion({
      key: meal.key,
      title: meal.label,
      glyph: meal.key,
      meta: String(options.length),
      open: openMeals.has(meal.key),
      body: `${options.map((option) => `
        <button class="item" data-action="edit-option" data-id="${esc(option.id)}">
          <span class="item__text"><span class="item__name">${esc(option.name)}</span>${option.items.length ? `<span class="item__detail">${esc(option.items.map((item) => item.name).join(", "))}</span>` : ""}</span>
          <span class="item__kcal num">${fmtInt(option.kcal)}</span>
        </button>`).join("")}
        <button class="item item--add" data-action="add-option" data-id="${meal.key}">${icon("plus", 18)}<span>Add a ${meal.label.toLowerCase()} option</span></button>`,
    });
  }).join("");
}

export function render() {
  const state = getState();
  const tab = getPref("foodTab", "foods") === "options" ? "options" : "foods";
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  return `
    <header class="page-head">
      <div class="page-head__text">
        <h1 class="page-title">Food</h1>
        <p class="page-sub">${count(state.foods.length, "food", "foods")}, ${count(state.options.length, "meal option", "meal options")}</p>
      </div>
      <div class="page-head__nav">
        ${UNDO}
        ${tab === "foods" ? `<button class="add-btn" data-action="add-food">${icon("plus", 18)}<span>Add food</span></button>` : ""}
      </div>
    </header>
    ${segmented("tab", TABS, tab, "Show")}
    <div class="list">${tab === "foods" ? foodsList(state) : optionsList(state)}</div>`;
}

export const actions = {
  tab: (el, { rerender }) => {
    setPref("foodTab", el.dataset.id);
    rerender();
  },
  toggle: (el) => toggleAccordion(el, getPref("foodTab", "foods") === "options" ? openMeals : openShelves),
  "add-food": () => openFoodEditor(null),
  "add-option": (el) => openOptionEditor(null, el.dataset.id),
  "edit-food": (el) => {
    const food = getState().foods.find((entry) => entry.id === el.dataset.id);
    if (food) openFoodEditor(food);
  },
  "edit-option": (el) => {
    const option = getState().options.find((entry) => entry.id === el.dataset.id);
    if (option) openOptionEditor(option);
  },
};
