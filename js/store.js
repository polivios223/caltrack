// The single source of truth. State lives in memory and is saved to this
// device's localStorage after every change. Sending it anywhere is the sync
// module's job, and only when the user has connected it.

import { sanitizeState, ValidationError } from "./model.js";

const STATE_KEY = "caltrack:state:v1";
const PREFS_KEY = "caltrack:prefs:v1";
// The data exactly as the first version left it (it held recipes), set aside once before it is brought forward.
const ARCHIVE_KEY = "caltrack:state:before-v2";

let state = null;
let prefs = {};
let loadError = null;
const listeners = new Set();

// Earlier versions of the data from this visit, newest last, so a change can be taken back.
const UNDO_LIMIT = 30;
let history = [];

function readJSON(key) {
  const text = localStorage.getItem(key);
  return text === null ? null : JSON.parse(text);
}

export function load() {
  try {
    const raw = readJSON(STATE_KEY);
    state = raw === null ? null : sanitizeState(raw);
    if (raw?.version === 1 && localStorage.getItem(ARCHIVE_KEY) === null) {
      try {
        localStorage.setItem(ARCHIVE_KEY, localStorage.getItem(STATE_KEY));
      } catch (error) {
        console.warn("Could not set the earlier data aside", error);
      }
    }
  } catch (error) {
    // Never overwrite data we could not read: keep it in storage and tell the user.
    console.error("Could not read saved data", error);
    loadError = error;
    state = null;
  }
  try {
    const savedPrefs = readJSON(PREFS_KEY);
    prefs = savedPrefs && typeof savedPrefs === "object" && !Array.isArray(savedPrefs) ? savedPrefs : {};
  } catch (error) {
    console.error("Could not read preferences", error);
    prefs = {};
  }
  if (navigator.storage?.persist) {
    navigator.storage.persist().catch((error) => console.warn("Persistent storage not granted", error));
  }
}

export const getState = () => state;
export const hasData = () => state !== null;
export const getLoadError = () => loadError;

function persist(next) {
  localStorage.setItem(STATE_KEY, JSON.stringify(next));
}

const savedListeners = new Set();

/** Tells the screen to redraw, and tells sync that the data changed. */
function notify({ quiet = false } = {}) {
  for (const listener of savedListeners) listener(state);
  if (!quiet) for (const listener of listeners) listener(state);
}

/** Calls `listener` after every saved change, including quiet ones that do not redraw the screen. */
export function onSaved(listener) {
  savedListeners.add(listener);
  return () => savedListeners.delete(listener);
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Applies a pure change `(state) => newState`. Returns { ok: true } or
 * { ok: false, message } so callers can show the reason next to the form.
 * `quiet` saves without redrawing the screen, for a field the user is still
 * typing in: redrawing would take the keyboard away.
 */
export function dispatch(change, { quiet = false } = {}) {
  try {
    const previous = state;
    const next = change(state);
    persist(next);
    state = next;
    if (previous !== null && next !== previous) history = [...history, previous].slice(-UNDO_LIMIT);
    notify({ quiet });
    return { ok: true };
  } catch (error) {
    if (error instanceof ValidationError) return { ok: false, message: error.message };
    console.error("Could not save the change", error);
    const full = error?.name === "QuotaExceededError";
    return {
      ok: false,
      message: full
        ? "This device's storage for the app is full. Save a backup, then remove old data."
        : "Something went wrong and the change was not saved.",
    };
  }
}

export const canUndo = () => history.length > 0;

/** Goes back to the data as it was before the last change. Returns false when there is nothing to undo. */
export function undo() {
  if (!history.length) return false;
  const previous = history[history.length - 1];
  try {
    persist(previous);
  } catch (error) {
    console.error("Could not undo", error);
    return false;
  }
  history = history.slice(0, -1);
  state = previous;
  notify();
  return true;
}

/**
 * An "Undo" for a toast, tied to the change just made. If anything else has
 * changed by the time it is tapped, it refuses instead of undoing that other thing.
 * `onRefused` is told so the user can be.
 */
export function undoAction(onRefused) {
  const made = state;
  return {
    label: "Undo",
    run: () => {
      if (state !== made || !undo()) onRefused?.();
    },
  };
}

/**
 * Replaces everything (first start, import, erase). `next` must already be trusted.
 * Throws if the device cannot store it; nothing is changed in that case.
 */
export function replaceState(next) {
  if (next === null) localStorage.removeItem(STATE_KEY);
  else persist(next);
  history = [];
  state = next;
  loadError = null;
  notify();
}

export function getPref(name, fallback = null) {
  return Object.hasOwn(prefs, name) ? prefs[name] : fallback;
}

export function setPref(name, value) {
  prefs = { ...prefs, [name]: value };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch (error) {
    console.warn("Could not save a preference", error);
  }
}
