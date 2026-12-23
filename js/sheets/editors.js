// The small forms: one line of a meal or of a meal option, a saved food, a program.

import { fmtInt, fmtQty, isISODate, parseKcal, parseQty, todayISO } from "../format.js";
import { categoryChoices } from "../calc.js";
import { guessCategory, OTHER, removeFood, removeMealItem, removeProgram, saveFood, saveProgram, updateMealItem } from "../model.js";
import { dispatch, getState, undoAction } from "../store.js";
import { esc, icon, toast, undoRefused } from "../ui/dom.js";
import { closeSheet, confirmSheet, fieldValue, openSheet, refreshSheet, showFormError } from "../ui/sheet.js";
import { segmented } from "../ui/parts.js";

const errorSlot = '<p class="form-error" role="alert" hidden></p>';

const textField = (label, name, value, extra = "") => `
  <label class="field"><span class="field__label">${label}</span>
    <input class="field__input" name="${name}" autocomplete="off" value="${esc(value)}" ${extra}></label>`;

const numberField = (label, name, value, mode = "numeric") => `
  <label class="field"><span class="field__label">${label}</span>
    <input class="field__input num" name="${name}" inputmode="${mode}" autocomplete="off" value="${esc(value)}"></label>`;

const deleteButton = (label) => `<button class="icon-btn icon-btn--danger" data-action="delete" aria-label="${label}">${icon("trash", 20)}</button>`;

/** Reads the save result: closes the sheet when it worked, else shows why not. */
function settle(result, sheetEl, message) {
  if (!result.ok) {
    showFormError(sheetEl, result.message);
    return;
  }
  closeSheet();
  if (message) toast(message);
}

/**
 * Edits one line: name, amount and calories. `onSave(item)` and `onDelete()` return { ok, message }.
 * `allowUnknown` lets the calories stay empty.
 */
export function openLineEditor({ title, item, allowUnknown = false, onSave, onDelete }) {
  openSheet({
    title,
    tall: true,
    headEnd: () => deleteButton("Remove"),
    render: () => `
      ${textField("Name", "name", item.name, 'maxlength="60"')}
      ${textField("Amount (optional)", "detail", item.detail, 'maxlength="40"')}
      ${numberField(allowUnknown ? "Calories (leave empty if you don't know yet)" : "Calories", "kcal", item.kcal === null ? "" : fmtInt(item.kcal))}
      ${errorSlot}
      <button class="btn btn--primary btn--wide" data-action="save" data-primary>Save changes</button>`,
    actions: {
      save: (_el, sheetEl) => {
        const kcalText = fieldValue(sheetEl, "kcal");
        const kcal = kcalText === "" ? null : parseKcal(kcalText);
        if (kcalText !== "" && kcal === null) {
          showFormError(sheetEl, "Type the calories as a number.");
          return;
        }
        settle(onSave({ ...item, name: fieldValue(sheetEl, "name"), detail: fieldValue(sheetEl, "detail"), kcal }), sheetEl);
      },
      delete: (_el, sheetEl) => settle(onDelete(), sheetEl),
    },
  });
}

/** Edits something already logged in a meal. */
export function openItemEditor({ date, meal, item }) {
  openLineEditor({
    title: "Edit entry",
    item,
    onSave: (next) => dispatch((state) => updateMealItem(state, date, meal, next)),
    onDelete: () => {
      const result = dispatch((state) => removeMealItem(state, date, meal, item.id));
      if (result.ok) toast("Removed", { action: undoAction(undoRefused) });
      return result;
    },
  });
}

const NEW_CATEGORY = "__new__";
const UNIT_OPTIONS = [{ value: "g", label: "Grams" }, { value: "ml", label: "Millilitres" }, { value: "piece", label: "Pieces" }];

/** Adds a food to the list, or edits one. `food` null starts a new one. */
export function openFoodEditor(food) {
  const draft = food
    ? { name: food.name, kcal: fmtInt(food.kcal), per: fmtQty(food.per), unit: food.unit, category: food.category, newCategory: "" }
    : { name: "", kcal: "", per: "100", unit: "g", category: OTHER, newCategory: "" };
  // For a new food the category follows the name as it is typed, until the user picks one.
  let categoryChosen = Boolean(food);
  // Redrawing the sheet resets what the fields count as typed, so unsaved work is tracked here.
  let dirty = false;
  const choices = categoryChoices(getState().foods);
  openSheet({
    title: food ? "Edit food" : "Add food",
    tall: true,
    headEnd: () => (food ? deleteButton("Delete this food") : ""),
    render: () => `
      ${textField("Name", "name", draft.name, 'maxlength="60"')}
      <span class="field__label">Measured in</span>
      ${segmented("unit", UNIT_OPTIONS, draft.unit, "Measured in")}
      <div class="field-pair">
        ${numberField("Calories", "kcal", draft.kcal)}
        ${numberField(draft.unit === "piece" ? "For how many pieces" : `For how many ${draft.unit}`, "per", draft.per, "decimal")}
      </div>
      <label class="field"><span class="field__label">Category</span>
        <span class="select">
          <select class="field__input" name="category">
            ${choices.map((choice) => `<option${choice === draft.category ? " selected" : ""}>${esc(choice)}</option>`).join("")}
            <option value="${NEW_CATEGORY}"${draft.category === NEW_CATEGORY ? " selected" : ""}>New category…</option>
          </select>${icon("chevron", 18)}
        </span></label>
      ${draft.category === NEW_CATEGORY ? textField("Name of the new category", "newCategory", draft.newCategory, 'maxlength="30"') : ""}
      ${errorSlot}
      <button class="btn btn--primary btn--wide" data-action="save" data-primary>${food ? "Save changes" : "Add food"}</button>`,
    isDirty: () => dirty,
    onInput: (target, sheetEl) => {
      if (Object.hasOwn(draft, target.name)) {
        draft[target.name] = target.value;
        dirty = true;
      }
      if (target.name === "category") {
        categoryChosen = true;
        refreshSheet();
        if (draft.category === NEW_CATEGORY) document.querySelector('.sheet [name="newCategory"]')?.focus();
      } else if (target.name === "name" && !categoryChosen) {
        draft.category = guessCategory(draft.name);
        sheetEl.querySelector('[name="category"]').value = draft.category;
      }
    },
    actions: {
      unit: (el) => {
        const wasPiece = draft.unit === "piece";
        dirty = dirty || draft.unit !== el.dataset.id;
        draft.unit = el.dataset.id;
        // Keep the usual "per" for the unit unless the user typed their own.
        if (draft.unit === "piece" && draft.per === "100") draft.per = "1";
        if (draft.unit !== "piece" && wasPiece && draft.per === "1") draft.per = "100";
        refreshSheet();
      },
      save: (_el, sheetEl) => {
        const kcal = parseKcal(draft.kcal);
        const per = parseQty(draft.per);
        if (kcal === null || per === null) {
          showFormError(sheetEl, "Type the calories and the amount they are for as numbers.");
          return;
        }
        const category = draft.category === NEW_CATEGORY ? draft.newCategory.trim() : draft.category;
        if (!category) {
          showFormError(sheetEl, "Give the new category a name.");
          return;
        }
        const next = { id: food?.id, name: draft.name, kcal, per, unit: draft.unit, category };
        const result = dispatch((state) => saveFood(state, next));
        if (result.ok) dirty = false;
        settle(result, sheetEl, food ? "Saved" : "Food added");
      },
      delete: async () => {
        const sure = await confirmSheet({
          title: "Delete this food?",
          body: `"${food.name}" leaves your food list. Days where you already logged it keep their calories.`,
          confirmLabel: "Delete food",
          danger: true,
        });
        if (!sure) return;
        dirty = false;
        closeSheet();
        dispatch((state) => removeFood(state, food.id));
        toast("Food deleted", { action: undoAction(undoRefused) });
      },
    },
  });
}

const LENGTH_OPTIONS = [{ value: "8", label: "8 weeks" }, { value: "12", label: "12 weeks" }, { value: "other", label: "Other" }];

/** Adds a program (a start date and a length in weeks), or edits one. */
export function openProgramEditor(program) {
  const weeks = program ? String(program.weeks) : "8";
  const draft = {
    name: program?.name ?? "",
    start: program?.start ?? todayISO(),
    length: weeks === "8" || weeks === "12" ? weeks : "other",
    weeks,
  };
  openSheet({
    title: program ? "Edit program" : "New program",
    tall: true,
    headEnd: () => (program ? deleteButton("Delete this program") : ""),
    render: () => `
      ${textField("Name", "name", draft.name, 'maxlength="60" placeholder="For example Summer cut"')}
      <label class="field"><span class="field__label">Starts on</span>
        <input class="field__input" name="start" type="date" value="${esc(draft.start)}"></label>
      <p class="hint">Weeks run Monday to Sunday. Week 1 is the week that holds this date.</p>
      <span class="field__label">How long</span>
      ${segmented("length", LENGTH_OPTIONS, draft.length, "How long")}
      ${draft.length === "other" ? numberField("Number of weeks", "weeks", draft.weeks) : ""}
      ${errorSlot}
      <button class="btn btn--primary btn--wide" data-action="save" data-primary>${program ? "Save changes" : "Add program"}</button>`,
    onInput: (target) => {
      if (Object.hasOwn(draft, target.name)) draft[target.name] = target.value;
    },
    actions: {
      length: (el) => {
        draft.length = el.dataset.id;
        if (draft.length !== "other") draft.weeks = draft.length;
        refreshSheet();
      },
      save: (_el, sheetEl) => {
        if (!isISODate(draft.start)) {
          showFormError(sheetEl, "Choose the day the program starts.");
          return;
        }
        const count = /^\d+$/.test(draft.weeks.trim()) ? Number(draft.weeks) : 0;
        const next = { id: program?.id, name: draft.name.trim() || "Program", start: draft.start, weeks: count };
        settle(dispatch((state) => saveProgram(state, next)), sheetEl, program ? "Saved" : "Program added");
      },
      delete: async () => {
        const sure = await confirmSheet({
          title: "Delete this program?",
          body: "Only the week numbers go. Everything you logged on those days stays.",
          confirmLabel: "Delete program",
          danger: true,
        });
        if (!sure) return;
        closeSheet();
        dispatch((state) => removeProgram(state, program.id));
        toast("Program deleted", { action: undoAction(undoRefused) });
      },
    },
  });
}
