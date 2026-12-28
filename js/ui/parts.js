// Pieces of screen shared by more than one view.

import { fmtInt } from "../format.js";
import { esc, icon } from "./dom.js";

/** Takes back the last change. Hidden by main.js until there is one to take back. */
export const UNDO = `<button class="icon-btn undo-btn" data-action="undo" aria-label="Undo the last change" hidden>${icon("undo", 20)}</button>`;

/**
 * A glass strip with a label on the left and a figure on the right, where a result
 * is written. A null `value` leaves the figure blank: not written is not zero.
 */
export function strip(label, value, { large = false, result = false } = {}) {
  const empty = value === null || value === "";
  return `<span class="strip${empty ? " is-empty" : ""}${large ? " strip--large" : ""}${result ? " strip--result" : ""}">
    <span class="strip__label">${esc(label)}</span><span class="strip__value num">${empty ? "" : esc(value)}</span>
  </span>`;
}

/** The day's result: named "Deficit" or "Surplus" by its sign, blank until both numbers exist. */
export function deficitStrip(deficit, options) {
  // The day's result is set apart from the rows above it. A surplus wears the same colour.
  const set = { ...options, result: true };
  if (deficit === null) return strip("Deficit", null, set);
  if (deficit < 0) return strip("Surplus", fmtInt(-deficit), set);
  return strip("Deficit", fmtInt(deficit), set);
}

/** A row of choices where one is selected. `options`: [{ value, label }]. */
export function segmented(action, options, selected, label) {
  return `<div class="seg" role="group" aria-label="${esc(label)}">${options.map((option) => `
    <button class="seg__btn${option.value === selected ? " is-on" : ""}" data-action="${action}" data-id="${esc(option.value)}" aria-pressed="${option.value === selected}">${esc(option.label)}</button>`).join("")}
  </div>`;
}

/** A search field with a lens. `name` is how the view finds it; `label` is read out, never shown. */
export function searchField({ name, placeholder, value, label }) {
  return `<label class="search-box">${icon("search", 18)}
    <input class="field__input" name="${name}" type="search" autocomplete="off" autocapitalize="none" enterkeyhint="search" placeholder="${esc(placeholder)}" aria-label="${esc(label)}" value="${esc(value)}"></label>`;
}

// The icon each usual food shelf wears. A shelf the user named gets the plain one.
const SHELF_GLYPHS = {
  "Meat & fish": "fish",
  "Dairy & eggs": "egg",
  "Grains & potatoes": "wheat",
  "Fruit & vegetables": "snack",
  "Nuts & spreads": "nut",
  Sweets: "sweet",
  "Sauces & extras": "bottle",
  Drinks: "glass",
  Other: "box",
};

export const shelfGlyph = (category) => (Object.hasOwn(SHELF_GLYPHS, category) ? SHELF_GLYPHS[category] : "shelf");

/**
 * A section that folds away under its heading. `glyph` names an icon shown before the title.
 * The view keeps the set of open keys and passes each section's state in.
 */
export function accordion({ key, title, meta = "", glyph = null, open = false, body }) {
  return `
    <section class="acc${open ? " is-open" : ""}">
      <button class="acc__head" data-action="toggle" data-id="${esc(key)}" aria-expanded="${open}">
        ${glyph ? `<span class="acc__glyph">${icon(glyph, 24)}</span>` : ""}
        <span class="acc__title">${esc(title)}</span>
        <span class="acc__meta num">${esc(meta)}</span>
        <span class="acc__chevron">${icon("right", 18)}</span>
      </button>
      <div class="acc__body"><div class="acc__inner">${body}</div></div>
    </section>`;
}

/** Folds or unfolds the tapped section in place, so it can animate, and records it in `open`. */
export function toggleAccordion(button, open) {
  const key = button.dataset.id;
  const now = !open.has(key);
  if (now) open.add(key);
  else open.delete(key);
  button.setAttribute("aria-expanded", String(now));
  button.closest(".acc").classList.toggle("is-open", now);
}
