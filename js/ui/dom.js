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
  chevron: '<path d="M6 9l6 6 6-6"/>',
  breakfast: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 6v3M4.6 10.6l2 2M19.4 10.6l-2 2"/>',
  snack: '<path d="M12 8.4c-1.4-1.3-3.9-1.5-5.4.1-1.9 2-1.4 6 .6 8.700 1.200 1.600 2.800 2.100 4.800 1 2 1.100 3.600.6 4.800-1 2-2.700 2.500-6.700.6-8.700-1.500-1.600-4-1.400-5.400-.1z"/><path d="M12 8.400c0-1.900.9-3.200 2.600-3.700"/>',
  lunch: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3.500v2.200M12 18.300v2.200M3.500 12h2.200M18.300 12h2.200M6 6l1.600 1.600M16.400 16.400L18 18M6 18l1.600-1.600M16.400 7.600L18 6"/>',
  dinner: '<path d="M19.500 14.200A7.800 7.800 0 0 1 9.800 4.500a7.800 7.800 0 1 0 9.700 9.700z"/>',
  week: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  trends: '<path d="M4 17l5-6 4 3 7-9"/><path d="M4 20.5h16"/>',
  food: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M9 7.5c0-1.4 1.2-1.4 1.2-2.8M13.5 7.5c0-1.4 1.2-1.4 1.2-2.8"/>',
  settings: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  // food shelves: one simple outline each, same weight and size as the rest
  fish: '<path d="M6 12c2-3 4.8-4.5 7.5-4.5 3.200 0 5.800 1.700 8 4.500-2.200 2.800-4.800 4.500-8 4.500C10.800 16.500 8 15 6 12z"/><path d="M2.5 8.500L6 12l-3.500 3.500M16.800 11.300v.01"/>',
  egg: '<path d="M12 3.500c-3 0-6 5-6 9.500a6 6 0 0 0 12 0c0-4.500-3-9.500-6-9.500z"/>',
  wheat: '<path d="M12 21V4.500M12 9L8.500 6.500M12 9l3.500-2.500M12 13l-3.500-2.500M12 13l3.500-2.500M12 17l-3.500-2.500M12 17l3.500-2.500"/>',
  nut: '<path d="M12 3.500c4 3 5.500 6.500 5.500 9.500a5.500 5.500 0 0 1-11 0c0-3 1.500-6.500 5.500-9.500z"/><path d="M12 9.500v6.500"/>',
  sweet: '<path d="M6 12h12l-1.500 8h-9z"/><path d="M7 12a5 5 0 0 1 10 0M12 4v3"/>',
  bottle: '<path d="M10 3h4v3.500l2 3V20a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9.500l2-3z"/>',
  glass: '<path d="M7 4h10l-1.200 16H8.200zM7.500 9.500h9"/>',
  box: '<path d="M5 8.500L12 5l7 3.500v7L12 19l-7-3.500zM5 8.500l7 3.500 7-3.500M12 12v7"/>',
  shelf: '<path d="M5 7h14M5 12h14M5 17h9"/>',
};

export function icon(name, size = 22) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
}

/** Said when an Undo is tapped after something else has changed in the meantime. */
export const undoRefused = () => toast("Something else changed since, so this was not undone.", { tone: "error" });

/** Takes any message off the screen, for when something opens over it. */
export function clearToast() {
  clearTimeout(toastTimer);
  toastAction = null;
  const root = document.getElementById("toast-root");
  if (root) root.innerHTML = "";
}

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
