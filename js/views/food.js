// The food list and the recipes, each with its calories.

import { recipeTotal, searchByName } from "../calc.js";
import { fmtInt } from "../format.js";
import { openFoodEditor } from "../sheets/editors.js";
import { perLabel } from "../sheets/picker.js";
import { openRecipeEditor } from "../sheets/recipe-editor.js";
import { getPref, getState, setPref } from "../store.js";
import { esc, icon } from "../ui/dom.js";
import { segmented, UNDO } from "../ui/parts.js";

const TABS = [{ value: "foods", label: "Foods" }, { value: "recipes", label: "Recipes" }];

function foodsList(state) {
  if (!state.foods.length) return '<p class="empty">No foods yet. Add the ones you eat often, with their calories, and logging a meal becomes two taps.</p>';
  return searchByName(state.foods, "").map((food) => `
    <button class="item" data-action="edit-food" data-id="${esc(food.id)}">
      <span class="item__text"><span class="item__name">${esc(food.name)}</span></span>
      <span class="item__kcal item__kcal--note num">${esc(perLabel(food))}</span>
    </button>`).join("");
}

function recipesList(state) {
  if (!state.recipes.length) return '<p class="empty">No recipes yet. A recipe adds up its ingredients, so you log the whole dish at once.</p>';
  return searchByName(state.recipes, "").map((recipe) => {
    const sum = recipeTotal(recipe);
    return `
      <button class="item" data-action="edit-recipe" data-id="${esc(recipe.id)}">
        <span class="item__text"><span class="item__name">${esc(recipe.name)}</span>
          <span class="item__detail">${recipe.ingredients.length} ${recipe.ingredients.length === 1 ? "ingredient" : "ingredients"}</span></span>
        <span class="item__kcal num${sum.incomplete ? " is-missing" : ""}">${sum.incomplete ? "calories missing" : fmtInt(sum.kcal)}</span>
      </button>`;
  }).join("");
}

export function render() {
  const state = getState();
  const tab = getPref("foodTab", "foods") === "recipes" ? "recipes" : "foods";
  return `
    <header class="page-head">
      <div class="page-head__text">
        <h1 class="page-title">Food</h1>
        <p class="page-sub">${state.foods.length} foods, ${state.recipes.length} recipes</p>
      </div>
      <div class="page-head__nav">
        ${UNDO}
        <button class="add-btn" data-action="${tab === "foods" ? "add-food" : "add-recipe"}">${icon("plus", 18)}<span>${tab === "foods" ? "Add food" : "Add recipe"}</span></button>
      </div>
    </header>
    ${segmented("tab", TABS, tab, "Show")}
    <div class="list">${tab === "foods" ? foodsList(state) : recipesList(state)}</div>`;
}

export const actions = {
  tab: (el, { rerender }) => {
    setPref("foodTab", el.dataset.id);
    rerender();
  },
  "add-food": () => openFoodEditor(null),
  "add-recipe": () => openRecipeEditor(null),
  "edit-food": (el) => {
    const food = getState().foods.find((entry) => entry.id === el.dataset.id);
    if (food) openFoodEditor(food);
  },
  "edit-recipe": (el) => {
    const recipe = getState().recipes.find((entry) => entry.id === el.dataset.id);
    if (recipe) openRecipeEditor(recipe);
  },
};
