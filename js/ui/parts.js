// Pieces of screen shared by more than one view.

import { fmtInt } from "../format.js";
import { esc, icon } from "./dom.js";

/** Takes back the last change. Hidden by main.js until there is one to take back. */
export const UNDO = `<button class="icon-btn undo-btn" data-action="undo" aria-label="Undo the last change" hidden>${icon("undo", 20)}</button>`;

/**
 * A highlighter stroke with a label and a figure on it, as on the paper page.
 * `tone`: deficit (olive), surplus (orange), total (pink), figure (yellow).
 */
export function mark(tone, label, value, { large = false } = {}) {
  const empty = value === null || value === "";
  return `<span class="mark mark--${tone}${empty ? " is-empty" : ""}${large ? " mark--large" : ""}">
    <span class="mark__label">${esc(label)}</span><span class="mark__value num">${empty ? "" : esc(value)}</span>
  </span>`;
}

/** The deficit stroke: olive for a deficit, orange and renamed for a surplus, blank until both numbers exist. */
export function deficitMark(deficit, options) {
  if (deficit === null) return mark("deficit", "Deficit", null, options);
  if (deficit < 0) return mark("surplus", "Surplus", fmtInt(-deficit), options);
  return mark("deficit", "Deficit", fmtInt(deficit), options);
}

/** A row of choices where one is selected. `options`: [{ value, label }]. */
export function segmented(action, options, selected, label) {
  return `<div class="seg" role="group" aria-label="${esc(label)}">${options.map((option) => `
    <button class="seg__btn${option.value === selected ? " is-on" : ""}" data-action="${action}" data-id="${esc(option.value)}" aria-pressed="${option.value === selected}">${esc(option.label)}</button>`).join("")}
  </div>`;
}
