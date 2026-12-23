// Choosing what was eaten: a saved food with an amount, a saved recipe, something
// eaten recently, or calories typed by hand. The same sheet picks recipe ingredients.

import { foodKcal, recentItems, recipeTotal, searchByName } from "../calc.js";
import { fmtInt, fmtQty, parseKcal, parseQty } from "../format.js";
import { getState } from "../store.js";
import { esc, icon } from "../ui/dom.js";
import { closeSheet, fieldValue, openSheet, refreshSheet, showFormError } from "../ui/sheet.js";

const UNIT_WORD = { g: "g", ml: "ml", piece: "piece" };

/** "68 kcal per 20 g", or "130 kcal each" for something counted in pieces. */
export function perLabel(food) {
  if (food.unit === "piece" && food.per === 1) return `${fmtInt(food.kcal)} kcal each`;
  return `${fmtInt(food.kcal)} kcal per ${fmtQty(food.per)} ${UNIT_WORD[food.unit]}${food.unit === "piece" ? "s" : ""}`;
}

function amountText(food, qty) {
  if (food.unit === "piece") return `${fmtQty(qty)} ${qty === 1 ? "piece" : "pieces"}`;
  return `${fmtQty(qty)} ${food.unit}`;
}

/**
 * `mode` "meal" offers recipes and recent items and stays open to add several things.
 * `mode` "ingredient" offers foods only, allows unknown calories, and closes after one.
 * `onPick({ name, detail, kcal })` returns { ok, message }.
 */
export function openPicker({ title, mode, total = null, onPick }) {
  const forMeal = mode === "meal";
  const ui = { step: "list", query: "", food: null, recipe: null };

  const row = (action, id, name, note) => `
    <button class="pick" data-action="${action}" data-id="${esc(id)}">
      <span class="pick__name">${esc(name)}</span><span class="pick__note num">${esc(note)}</span>
    </button>`;

  function listHTML() {
    const state = getState();
    const foods = searchByName(state.foods, ui.query);
    const recipes = forMeal ? searchByName(state.recipes, ui.query) : [];
    const recent = forMeal && !ui.query ? recentItems(state) : [];
    const groups = [];
    if (recent.length) {
      groups.push(`<h3 class="pick-group">Eaten lately</h3>${recent.map((item, index) => row("pick-recent", index, item.detail ? `${item.name}, ${item.detail}` : item.name, `${fmtInt(item.kcal)} kcal`)).join("")}`);
    }
    if (recipes.length) {
      groups.push(`<h3 class="pick-group">Recipes</h3>${recipes.map((recipe) => {
        const sum = recipeTotal(recipe);
        return row("pick-recipe", recipe.id, recipe.name, sum.incomplete ? "calories missing" : `${fmtInt(sum.kcal)} kcal`);
      }).join("")}`);
    }
    if (foods.length) {
      groups.push(`<h3 class="pick-group">Foods</h3>${foods.map((food) => row("pick-food", food.id, food.name, perLabel(food))).join("")}`);
    }
    if (!groups.length) {
      return `<p class="empty">${ui.query ? "Nothing matches that search." : "No foods saved yet."} Type the calories yourself, or add the food under Food.</p>`;
    }
    return groups.join("");
  }

  const back = () => `<button class="link back-link" data-action="to-list">${icon("left", 16)}<span>Back to the list</span></button>`;
  const errorSlot = '<p class="form-error" role="alert" hidden></p>';

  function render() {
    if (ui.step === "food") {
      const food = ui.food;
      return `${back()}
        <p class="pick-title">${esc(food.name)}</p>
        <p class="muted">${esc(perLabel(food))}</p>
        <label class="field"><span class="field__label">${food.unit === "piece" ? "How many" : `Amount in ${food.unit}`}</span>
          <input class="field__input num" name="qty" inputmode="decimal" autocomplete="off" value="${fmtQty(food.per)}"></label>
        ${errorSlot}
        <button class="btn btn--primary btn--wide" data-action="add-food" data-primary>Add <span id="pick-out" class="num">${fmtInt(food.kcal)}</span> kcal</button>`;
    }
    if (ui.step === "recipe") {
      const sum = recipeTotal(ui.recipe);
      return `${back()}
        <p class="pick-title">${esc(ui.recipe.name)}</p>
        <p class="muted">${fmtInt(sum.kcal)} kcal for the whole recipe${sum.incomplete ? ". Some ingredients have no calories yet, so this is too low." : ""}</p>
        <label class="field"><span class="field__label">How much of it (1 is the whole recipe, 0,5 is half)</span>
          <input class="field__input num" name="portions" inputmode="decimal" autocomplete="off" value="1"></label>
        ${errorSlot}
        <button class="btn btn--primary btn--wide" data-action="add-recipe" data-primary>Add <span id="pick-out" class="num">${fmtInt(sum.kcal)}</span> kcal</button>`;
    }
    if (ui.step === "quick") {
      return `${back()}
        <label class="field"><span class="field__label">${forMeal ? "What it was (optional)" : "Ingredient"}</span>
          <input class="field__input" name="name" autocomplete="off" maxlength="60"></label>
        ${forMeal ? "" : `<label class="field"><span class="field__label">Amount (optional), for example 250 g</span>
          <input class="field__input" name="detail" autocomplete="off" maxlength="40"></label>`}
        <label class="field"><span class="field__label">${forMeal ? "Calories" : "Calories (leave empty if you don't know yet)"}</span>
          <input class="field__input num" name="kcal" inputmode="numeric" autocomplete="off"></label>
        ${errorSlot}
        <button class="btn btn--primary btn--wide" data-action="add-quick" data-primary>Add</button>`;
    }
    return `
      <input class="field__input search" name="q" type="search" autocomplete="off" placeholder="${forMeal ? "Search foods and recipes" : "Search foods"}" aria-label="Search" value="${esc(ui.query)}">
      <button class="pick pick--own" data-action="to-quick">
        <span class="pick__name">${forMeal ? "Type the calories yourself" : "Type an ingredient yourself"}</span>${icon("right", 18)}
      </button>
      <div id="pick-list">${listHTML()}</div>`;
  }

  function finish(item, sheetEl) {
    const result = onPick(item);
    if (!result.ok) {
      showFormError(sheetEl, result.message);
      return;
    }
    if (!forMeal) {
      closeSheet();
      return;
    }
    ui.step = "list";
    ui.query = "";
    refreshSheet();
  }

  const show = (step, patch = {}) => {
    Object.assign(ui, patch, { step });
    refreshSheet();
  };

  openSheet({
    title,
    tall: true,
    headEnd: () => (total ? `<span class="sheet__total"><span class="num">${fmtInt(total())}</span> kcal</span>` : ""),
    render,
    onMount: (sheetEl) => {
      if (ui.step === "list") return;
      const first = sheetEl.querySelector(".field__input");
      first?.focus();
      if (ui.step !== "quick") first?.select();
    },
    onInput: (target, sheetEl) => {
      if (target.name === "q") {
        ui.query = target.value;
        sheetEl.querySelector("#pick-list").innerHTML = listHTML();
        return;
      }
      const out = sheetEl.querySelector("#pick-out");
      const amount = parseQty(target.value);
      if (!out || (target.name !== "qty" && target.name !== "portions")) return;
      if (amount === null) out.textContent = "0";
      else out.textContent = fmtInt(target.name === "qty" ? foodKcal(ui.food, amount) : Math.round(recipeTotal(ui.recipe).kcal * amount));
    },
    actions: {
      "to-list": () => show("list"),
      "to-quick": () => show("quick"),
      "pick-food": (el) => {
        const food = getState().foods.find((entry) => entry.id === el.dataset.id);
        if (food) show("food", { food });
      },
      "pick-recipe": (el) => {
        const recipe = getState().recipes.find((entry) => entry.id === el.dataset.id);
        if (recipe) show("recipe", { recipe });
      },
      "pick-recent": (el, sheetEl) => {
        const item = recentItems(getState())[Number(el.dataset.id)];
        if (item) finish(item, sheetEl);
      },
      "add-food": (_el, sheetEl) => {
        const qty = parseQty(fieldValue(sheetEl, "qty"));
        if (qty === null) {
          showFormError(sheetEl, "Type the amount as a number above zero.");
          return;
        }
        finish({ name: ui.food.name, detail: amountText(ui.food, qty), kcal: foodKcal(ui.food, qty) }, sheetEl);
      },
      "add-recipe": (_el, sheetEl) => {
        const portions = parseQty(fieldValue(sheetEl, "portions"));
        if (portions === null) {
          showFormError(sheetEl, "Type how much of the recipe as a number above zero.");
          return;
        }
        const kcal = Math.round(recipeTotal(ui.recipe).kcal * portions);
        finish({ name: ui.recipe.name, detail: portions === 1 ? "" : `× ${fmtQty(portions)}`, kcal }, sheetEl);
      },
      "add-quick": (_el, sheetEl) => {
        const kcalText = fieldValue(sheetEl, "kcal");
        const kcal = kcalText === "" ? null : parseKcal(kcalText);
        if (kcalText !== "" && kcal === null) {
          showFormError(sheetEl, "Type the calories as a number.");
          return;
        }
        const name = fieldValue(sheetEl, "name") || (forMeal ? "Calories" : "");
        finish({ name, detail: fieldValue(sheetEl, "detail"), kcal }, sheetEl);
      },
    },
  });
}
