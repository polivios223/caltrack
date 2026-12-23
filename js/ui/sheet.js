// Bottom sheets. A small stack: opening a sheet from a sheet covers the first,
// and closing it brings the first back, redrawn with fresh data.

import { esc, icon } from "./dom.js";

const stack = [];
let root = null;

const top = () => stack[stack.length - 1];

function ensureRoot() {
  if (root) return root;
  root = document.getElementById("sheet-root");
  root.addEventListener("click", (event) => {
    const sheet = top();
    if (!sheet) return;
    if (event.target.classList.contains("sheet-backdrop")) {
      // A stray tap beside the sheet must not throw away what was typed in it.
      if (!sheet.isBusy?.() && !hasUnsavedInput(sheet)) closeSheet();
      return;
    }
    const target = event.target.closest("[data-action]");
    if (!target || target.disabled) return;
    const name = target.dataset.action;
    if (name === "sheet-close") requestClose(sheet);
    else sheet.actions?.[name]?.(target, root.querySelector(".sheet"));
  });
  root.addEventListener("input", (event) => top()?.onInput?.(event.target, root.querySelector(".sheet")));
  root.addEventListener("submit", (event) => event.preventDefault());
  root.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.target.tagName !== "INPUT") return;
    const primary = root.querySelector("[data-primary]");
    if (!primary) return;
    event.preventDefault();
    primary.click();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && top()) requestClose(top());
  });
  return root;
}

function paint({ animate }) {
  const host = ensureRoot();
  const sheet = top();
  document.body.classList.toggle("sheet-open", Boolean(sheet));
  if (!sheet) {
    host.innerHTML = "";
    return;
  }
  const nested = stack.length > 1;
  host.innerHTML = `
    <div class="sheet-backdrop${animate ? " is-entering" : ""}">
      <section class="sheet${animate ? " is-entering" : ""}${sheet.tall ? " sheet--tall" : ""}" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <header class="sheet__head${nested ? " sheet__head--nested" : ""}">
          ${nested ? `<button class="icon-btn" data-action="sheet-close" aria-label="Back">${icon("left")}</button>` : ""}
          <h2 id="sheet-title" class="sheet__title">${esc(typeof sheet.title === "function" ? sheet.title() : sheet.title)}</h2>
          <span class="sheet__head-end">${sheet.headEnd ? sheet.headEnd() : ""}</span>
          ${nested ? "" : `<button class="icon-btn" data-action="sheet-close" aria-label="Close">${icon("close")}</button>`}
        </header>
        <div class="sheet__body">${sheet.render()}</div>
      </section>
    </div>`;
  sheet.onMount?.(host.querySelector(".sheet"));
}

/** True when a field in the open sheet holds something other than what it was drawn with. */
function hasUnsavedInput(sheet) {
  if (sheet.isDirty?.()) return true;
  return [...root.querySelectorAll(".sheet input, .sheet textarea")].some((el) => el.type !== "search" && el.value !== el.defaultValue);
}

/** Closes the sheet, asking first when it says it holds work that closing would lose. */
function requestClose(sheet) {
  if (sheet.isBusy?.()) return;
  if (!sheet.isDirty?.()) {
    closeSheet();
    return;
  }
  confirmSheet({ title: "Discard your changes?", body: "What you changed here has not been saved.", confirmLabel: "Discard changes", danger: true })
    .then((discard) => {
      if (discard && top() === sheet) closeSheet();
    });
}

/** Redraws only the right end of the top sheet's header (a running total), leaving its fields alone. */
export function refreshSheetHead() {
  const sheet = top();
  const slot = root?.querySelector(".sheet__head-end");
  if (sheet?.headEnd && slot) slot.innerHTML = sheet.headEnd();
}

/** Opens a sheet. `config`: { title, render(), actions, onInput, onMount, onClose, isDirty, isBusy, tall, headEnd }. */
export function openSheet(config) {
  stack.push(config);
  paint({ animate: true });
}

/** Redraws the top sheet in place, keeping its scroll position. */
export function refreshSheet() {
  const scroll = root?.querySelector(".sheet__body")?.scrollTop ?? 0;
  paint({ animate: false });
  const body = root?.querySelector(".sheet__body");
  if (body) body.scrollTop = scroll;
}

export function closeSheet() {
  if (!stack.length) return;
  const closed = stack.pop();
  if (!stack.length) leave();
  closed.onClose?.();
  paint({ animate: false });
}

const LEAVE_MS = 220;
let ghost = null;

/**
 * Lets the last sheet slide away. The sheet itself is closed at once, as before;
 * what moves is a copy that takes no taps and no focus, so nothing waits for it.
 */
function leave() {
  const shown = root?.querySelector(".sheet-backdrop");
  if (!shown || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  ghost?.remove();
  const scrolled = shown.querySelector(".sheet__body")?.scrollTop ?? 0;
  const copy = shown.cloneNode(true);
  // A copy would replay anything set to play on opening, such as the progress ring.
  for (const el of copy.querySelectorAll(".is-opening")) el.classList.remove("is-opening");
  copy.classList.remove("is-entering");
  copy.querySelector(".sheet")?.classList.remove("is-entering");
  copy.classList.add("is-leaving");
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  for (const el of copy.querySelectorAll("[id]")) el.removeAttribute("id");
  for (const el of copy.querySelectorAll("[role]")) el.removeAttribute("role");
  document.body.append(copy);
  // A copy starts scrolled to the top; put it where the sheet was, so it leaves as it looked.
  const body = copy.querySelector(".sheet__body");
  if (body) body.scrollTop = scrolled;
  ghost = copy;
  setTimeout(() => {
    copy.remove();
    if (ghost === copy) ghost = null;
  }, LEAVE_MS);
}

export const isSheetOpen = () => stack.length > 0;

/** Shows a problem next to the form of the top sheet. */
export function showFormError(sheetEl, message) {
  const slot = sheetEl.querySelector(".form-error");
  if (!slot) return;
  slot.textContent = message;
  slot.hidden = false;
}

/** The trimmed text of a named field in the sheet. */
export const fieldValue = (sheetEl, name) => sheetEl.querySelector(`[name="${name}"]`)?.value.trim() ?? "";

/** A yes/no question as a sheet. Resolves true when confirmed. */
export function confirmSheet({ title, body, confirmLabel = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    openSheet({
      title,
      render: () => `
        <p class="sheet__text">${esc(body)}</p>
        <div class="btn-row">
          <button class="btn btn--ghost" data-action="sheet-close">Cancel</button>
          <button class="btn ${danger ? "btn--danger" : "btn--primary"}" data-action="confirm">${esc(confirmLabel)}</button>
        </div>`,
      actions: {
        confirm: () => {
          answer = true;
          closeSheet();
        },
      },
      onClose: () => resolve(answer),
    });
  });
}
