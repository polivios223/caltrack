// A meal option: something eaten often at one meal, saved with its calories so it
// can be logged with one tap. The calories are typed, or added up from foods.
// Edits stay in a draft until "Save" is tapped.

import { fmtInt, parseKcal } from "../format.js";
import { MEALS, removeOption, saveOption } from "../model.js";
import { dispatch, undoAction } from "../store.js";
import { esc, icon, toast, undoRefused } from "../ui/dom.js";
import { segmented } from "../ui/parts.js";
import { closeSheet, confirmSheet, openSheet, refreshSheet, showFormError } from "../ui/sheet.js";
import { openLineEditor } from "./editors.js";
import { openPicker } from "./picker.js";

const ok = { ok: true };
const MEAL_CHOICES = MEALS.map((meal) => ({ value: meal.key, label: meal.label }));

/** `option` null starts a new one for `meal`. */
export function openOptionEditor(option, meal = MEALS[0].key) {
  let draft = option
    ? { name: option.name, meal: option.meal, kcal: fmtInt(option.kcal), items: option.items }
    : { name: "", meal, kcal: "", items: [] };
  let dirty = false;
  const change = (patch) => {
    draft = { ...draft, ...patch };
    dirty = true;
  };
  const total = () => draft.items.reduce((sum, item) => sum + item.kcal, 0);

  const itemRow = (item) => `
    <button class="item" data-action="edit-line" data-id="${esc(item.id)}">
      <span class="item__text"><span class="item__name">${esc(item.name)}</span>${item.detail ? `<span class="item__detail">${esc(item.detail)}</span>` : ""}</span>
      <span class="item__kcal num">${fmtInt(item.kcal)} kcal</span>
    </button>`;

  openSheet({
    title: option ? "Edit meal option" : "New meal option",
    tall: true,
    headEnd: () => (option ? `<button class="icon-btn icon-btn--danger" data-action="delete" aria-label="Delete this option">${icon("trash", 20)}</button>` : ""),
    render: () => `
      <label class="field"><span class="field__label">Name</span>
        <input class="field__input" name="name" autocomplete="off" maxlength="60" placeholder="For example Oats with yogurt" value="${esc(draft.name)}"></label>
      <span class="field__label">Meal</span>
      ${segmented("meal", MEAL_CHOICES, draft.meal, "Meal")}
      ${draft.items.length ? `
        <p class="option-total"><span>Calories</span><span class="num">${fmtInt(total())} kcal</span></p>` : `
        <label class="field"><span class="field__label">Calories</span>
          <input class="field__input num" name="kcal" inputmode="numeric" autocomplete="off" value="${esc(draft.kcal)}"></label>`}
      <section class="meal">
        <header class="meal__head">
          <h3 class="meal__name">Made of</h3>
          <span class="meal__total"></span>
          <button class="add-btn" data-action="add-line">${icon("plus", 18)}<span>Add</span></button>
        </header>
        ${draft.items.length ? `<div class="group">${draft.items.map(itemRow).join("")}</div>` : ""}
        ${draft.items.length ? "" : '<p class="hint">Optional. Add the foods it is made of and the calories are added up for you.</p>'}
      </section>
      <p class="form-error" role="alert" hidden></p>
      <button class="btn btn--primary btn--wide" data-action="save">${option ? "Save changes" : "Add option"}</button>`,
    isDirty: () => dirty,
    onInput: (target) => {
      if (target.name === "name" || target.name === "kcal") change({ [target.name]: target.value });
    },
    actions: {
      meal: (el) => {
        change({ meal: el.dataset.id });
        refreshSheet();
      },
      "add-line": () => openPicker({
        title: "Add to this option",
        mode: "ingredient",
        onPick: (item) => {
          change({ items: [...draft.items, { ...item, id: crypto.randomUUID() }] });
          return ok;
        },
      }),
      "edit-line": (el) => {
        const item = draft.items.find((entry) => entry.id === el.dataset.id);
        if (!item) return;
        openLineEditor({
          title: "Edit line",
          item,
          onSave: (next) => {
            if (!next.name) return { ok: false, message: "Give it a name." };
            if (next.kcal === null) return { ok: false, message: "Type the calories as a number." };
            change({ items: draft.items.map((entry) => (entry.id === next.id ? next : entry)) });
            return ok;
          },
          onDelete: () => {
            change({ items: draft.items.filter((entry) => entry.id !== item.id) });
            return ok;
          },
        });
      },
      save: (_el, sheetEl) => {
        const typed = parseKcal(draft.kcal);
        if (!draft.items.length && typed === null) {
          showFormError(sheetEl, "Type the calories as a number, or add what the option is made of.");
          return;
        }
        const result = dispatch((state) => saveOption(state, { id: option?.id, name: draft.name, meal: draft.meal, kcal: typed, items: draft.items }));
        if (!result.ok) {
          showFormError(sheetEl, result.message);
          return;
        }
        dirty = false;
        closeSheet();
        toast(option ? "Saved" : "Option added");
      },
      delete: async () => {
        const sure = await confirmSheet({
          title: "Delete this option?",
          body: `"${option.name}" leaves your meal options. Days where you already logged it keep their calories.`,
          confirmLabel: "Delete option",
          danger: true,
        });
        if (!sure) return;
        dirty = false;
        closeSheet();
        dispatch((state) => removeOption(state, option.id));
        toast("Option deleted", { action: undoAction(undoRefused) });
      },
    },
  });
}
