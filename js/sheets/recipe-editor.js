// A recipe: a name, its ingredients with their calories, and a note on how to make it.
// Edits stay in a draft until "Save" is tapped.

import { recipeTotal } from "../calc.js";
import { fmtInt } from "../format.js";
import { removeRecipe, saveRecipe } from "../model.js";
import { dispatch, undoAction } from "../store.js";
import { esc, icon, toast, undoRefused } from "../ui/dom.js";
import { closeSheet, confirmSheet, openSheet, refreshSheet, showFormError } from "../ui/sheet.js";
import { openLineEditor } from "./editors.js";
import { openPicker } from "./picker.js";

const ok = { ok: true };

export function openRecipeEditor(recipe) {
  let draft = recipe
    ? { name: recipe.name, note: recipe.note, ingredients: recipe.ingredients }
    : { name: "", note: "", ingredients: [] };
  let dirty = false;
  const setIngredients = (ingredients) => {
    draft = { ...draft, ingredients };
    dirty = true;
  };

  function ingredientRow(item) {
    const label = item.detail ? `${item.detail} ${item.name}` : item.name;
    return `
      <button class="item" data-action="edit-ingredient" data-id="${esc(item.id)}">
        <span class="item__text"><span class="item__name">${esc(label)}</span></span>
        <span class="item__kcal num${item.kcal === null ? " is-missing" : ""}">${item.kcal === null ? "add kcal" : fmtInt(item.kcal)}</span>
      </button>`;
  }

  openSheet({
    title: recipe ? "Edit recipe" : "New recipe",
    tall: true,
    headEnd: () => (recipe ? `<button class="icon-btn icon-btn--danger" data-action="delete" aria-label="Delete this recipe">${icon("trash", 20)}</button>` : ""),
    render: () => {
      const sum = recipeTotal(draft);
      return `
        <label class="field"><span class="field__label">Name</span>
          <input class="field__input" name="name" autocomplete="off" maxlength="60" value="${esc(draft.name)}"></label>
        <section class="meal">
          <header class="meal__head">
            <h3 class="meal__name">Ingredients</h3>
            <span class="meal__total num">${sum.kcal > 0 ? fmtInt(sum.kcal) : ""}</span>
            <button class="add-btn" data-action="add-ingredient">${icon("plus", 18)}<span>Add</span></button>
          </header>
          ${draft.ingredients.map(ingredientRow).join("")}
          ${draft.ingredients.length && sum.incomplete ? '<p class="hint">Some ingredients have no calories yet, so the total is too low. Tap one to fill it in.</p>' : ""}
        </section>
        <label class="field"><span class="field__label">How to make it (optional)</span>
          <textarea class="field__input field__input--area" name="note" maxlength="400" rows="3">${esc(draft.note)}</textarea></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn btn--primary btn--wide" data-action="save">${recipe ? "Save changes" : "Add recipe"}</button>`;
    },
    isDirty: () => dirty,
    onInput: (target) => {
      if (target.name !== "name" && target.name !== "note") return;
      draft = { ...draft, [target.name]: target.value };
      dirty = true;
    },
    actions: {
      "add-ingredient": () => openPicker({
        title: "Add ingredient",
        mode: "ingredient",
        onPick: (item) => {
          if (!item.name.trim()) return { ok: false, message: "Give the ingredient a name." };
          setIngredients([...draft.ingredients, { ...item, id: crypto.randomUUID() }]);
          return ok;
        },
      }),
      "edit-ingredient": (el) => {
        const item = draft.ingredients.find((entry) => entry.id === el.dataset.id);
        if (!item) return;
        openLineEditor({
          title: "Edit ingredient",
          item,
          allowUnknown: true,
          onSave: (next) => {
            if (!next.name) return { ok: false, message: "Give the ingredient a name." };
            setIngredients(draft.ingredients.map((entry) => (entry.id === next.id ? next : entry)));
            return ok;
          },
          onDelete: () => {
            setIngredients(draft.ingredients.filter((entry) => entry.id !== item.id));
            return ok;
          },
        });
      },
      save: (_el, sheetEl) => {
        const result = dispatch((state) => saveRecipe(state, { id: recipe?.id, ...draft }));
        if (!result.ok) {
          showFormError(sheetEl, result.message);
          return;
        }
        dirty = false;
        closeSheet();
        toast(recipe ? "Saved" : "Recipe added");
      },
      delete: async () => {
        const sure = await confirmSheet({
          title: "Delete this recipe?",
          body: `"${recipe.name}" leaves your recipes. Days where you already logged it keep their calories.`,
          confirmLabel: "Delete recipe",
          danger: true,
        });
        if (!sure) return;
        dirty = false;
        closeSheet();
        dispatch((state) => removeRecipe(state, recipe.id));
        toast("Recipe deleted", { action: undoAction(undoRefused) });
      },
    },
  });
}
