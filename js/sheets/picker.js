// Choosing what was eaten: one of the meal's saved options, a saved food with an
// amount, something eaten recently, or calories typed by hand. The same sheet
// picks the foods a meal option is made of.

import { foodGroups, foodKcal, recentItems, searchByName } from "../calc.js";
import { fmtInt, fmtQty, parseKcal, parseQty } from "../format.js";
import { MEALS } from "../model.js";
import { getState } from "../store.js";
import { esc, icon } from "../ui/dom.js";
import { accordion, searchField, shelfGlyph, toggleAccordion } from "../ui/parts.js";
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
 * `mode` "meal" offers the options saved for `meal` and recent items, and stays open to add several things.
 * `mode` "ingredient" offers foods only and closes after one.
 * `onPick({ name, detail, kcal })` returns { ok, message }.
 */
export function openPicker({ title, mode, meal = null, total = null, onPick }) {
  const forMeal = mode === "meal";
  const mealLabel = MEALS.find((entry) => entry.key === meal)?.label ?? "";
  const ui = { step: "list", query: "", food: null };
  const open = new Set();

  const row = (action, id, name, note) => `
    <button class="pick" data-action="${action}" data-id="${esc(id)}">
      <span class="pick__name">${esc(name)}</span><span class="pick__note num">${esc(note)}</span>
    </button>`;
  const foodRow = (food) => row("pick-food", food.id, food.name, perLabel(food));
  const optionRow = (option) => row("pick-option", option.id, option.name, `${fmtInt(option.kcal)} kcal`);

  function listHTML() {
    const state = getState();
    if (ui.query) {
      const options = forMeal ? searchByName(state.options, ui.query) : [];
      const foods = searchByName(state.foods, ui.query);
      if (!options.length && !foods.length) return '<p class="empty">Nothing matches that search. Type the calories yourself, or add the food under Food.</p>';
      return `${options.length ? `<h3 class="pick-group">Meal options</h3>${options.map(optionRow).join("")}` : ""}
        ${foods.length ? `<h3 class="pick-group">Foods</h3>${foods.map(foodRow).join("")}` : ""}`;
    }
    const parts = [];
    if (forMeal) {
      const options = searchByName(state.options.filter((option) => option.meal === meal), "");
      parts.push(`<h3 class="pick-group">${esc(mealLabel)} options</h3>${options.length
        ? options.map(optionRow).join("")
        : `<p class="hint hint--flush">None saved yet. Add your usual ${esc(mealLabel.toLowerCase())} options under Food, then log one with a single tap here.</p>`}`);
      const recent = recentItems(state);
      if (recent.length) {
        parts.push(`<h3 class="pick-group">Eaten lately</h3>${recent.map((item, index) => row("pick-recent", index, item.detail ? `${item.name}, ${item.detail}` : item.name, `${fmtInt(item.kcal)} kcal`)).join("")}`);
      }
    }
    const groups = foodGroups(state.foods);
    if (groups.length) {
      parts.push(`<h3 class="pick-group">Foods</h3>${groups.map((group) => accordion({
        key: group.category,
        title: group.category,
        glyph: shelfGlyph(group.category),
        meta: String(group.foods.length),
        open: open.has(group.category),
        body: group.foods.map(foodRow).join(""),
      })).join("")}`);
    } else if (!forMeal) {
      parts.push('<p class="empty">No foods saved yet. Type it yourself, or add the food under Food.</p>');
    }
    return parts.join("");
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
    if (ui.step === "quick") {
      const kcalField = `<label class="field"><span class="field__label">Calories</span>
          <input class="field__input num" name="kcal" inputmode="numeric" autocomplete="off"></label>`;
      // Logging to a meal, the number is what matters, so it comes first; the name is optional.
      if (forMeal) {
        return `${back()}
        ${kcalField}
        <label class="field"><span class="field__label">What it was (optional)</span>
          <input class="field__input" name="name" autocomplete="off" maxlength="60"></label>
        ${errorSlot}
        <button class="btn btn--primary btn--wide" data-action="add-quick" data-primary>Add</button>`;
      }
      return `${back()}
        <label class="field"><span class="field__label">What it is</span>
          <input class="field__input" name="name" autocomplete="off" maxlength="60"></label>
        <label class="field"><span class="field__label">Amount (optional), for example 250 g</span>
          <input class="field__input" name="detail" autocomplete="off" maxlength="40"></label>
        ${kcalField}
        ${errorSlot}
        <button class="btn btn--primary btn--wide" data-action="add-quick" data-primary>Add</button>`;
    }
    return `
      ${searchField({ name: "q", placeholder: forMeal ? "Search foods and options" : "Search foods", value: ui.query, label: "Search" })}
      <button class="glass-row glass-row--go" data-action="to-quick">
        <span class="glass-row__main">${forMeal ? "Type the calories yourself" : "Type it yourself"}</span>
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
      if (!out || target.name !== "qty") return;
      const amount = parseQty(target.value);
      out.textContent = amount === null ? "0" : fmtInt(foodKcal(ui.food, amount));
    },
    actions: {
      "to-list": () => show("list"),
      "to-quick": () => show("quick"),
      toggle: (el) => toggleAccordion(el, open),
      "pick-food": (el) => {
        const food = getState().foods.find((entry) => entry.id === el.dataset.id);
        if (food) show("food", { food });
      },
      "pick-option": (el, sheetEl) => {
        const option = getState().options.find((entry) => entry.id === el.dataset.id);
        if (option) finish({ name: option.name, detail: "", kcal: option.kcal }, sheetEl);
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
      "add-quick": (_el, sheetEl) => {
        const kcal = parseKcal(fieldValue(sheetEl, "kcal"));
        if (kcal === null) {
          showFormError(sheetEl, "Type the calories as a number.");
          return;
        }
        const name = fieldValue(sheetEl, "name") || (forMeal ? "Calories" : "");
        if (!name) {
          showFormError(sheetEl, "Give it a name.");
          return;
        }
        finish({ name, detail: fieldValue(sheetEl, "detail"), kcal }, sheetEl);
      },
    },
  });
}
