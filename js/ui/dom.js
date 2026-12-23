// Small DOM helpers shared by every screen.

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escapes text for safe use inside HTML content and attribute values. */
export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

// Line icons drawn on a 24-unit grid. Kept here so the page needs no icon files.
const ICONS = {
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  undo: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5"/>',
  week: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 4v16M4 9.3h16M4 14.6h16"/>',
  trends: '<path d="M4 17l5-6 4 3 7-9"/><path d="M4 20.5h16"/>',
  food: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M9 7.5c0-1.4 1.2-1.4 1.2-2.8M13.5 7.5c0-1.4 1.2-1.4 1.2-2.8"/>',
  settings: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
};

export function icon(name, size = 22) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
}

/** Said when an Undo is tapped after something else has changed in the meantime. */
export const undoRefused = () => toast("Something else changed since, so this was not undone.", { tone: "error" });

let toastTimer = null;
let toastAction = null;

/** A short message near the bottom. `action` ({ label, run }) adds one button, such as Undo. */
export function toast(message, { tone = "info", action = null } = {}) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  if (!root.dataset.wired) {
    root.dataset.wired = "1";
    root.addEventListener("click", (event) => {
      if (!event.target.closest(".toast__action")) return;
      const run = toastAction;
      toastAction = null;
      clearTimeout(toastTimer);
      root.innerHTML = "";
      run?.();
    });
  }
  toastAction = action?.run ?? null;
  const button = action ? `<button class="toast__action">${esc(action.label)}</button>` : "";
  root.innerHTML = `<div class="toast${tone === "error" ? " toast--error" : ""}" role="status"><span>${esc(message)}</span>${button}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    root.innerHTML = "";
    toastAction = null;
  }, action ? 5500 : 3000);
}
