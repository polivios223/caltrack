// Programs, backup and erase.

import { exportBackup, pickBackupFile } from "../backup.js";
import { programFirstMonday, programLastMonday } from "../calc.js";
import { addDays, diffDays, fmtDate, mondayOf, todayISO } from "../format.js";
import { openProgramEditor } from "../sheets/editors.js";
import { getPref, getState, replaceState, setPref } from "../store.js";
import { esc, icon, toast } from "../ui/dom.js";
import { confirmSheet } from "../ui/sheet.js";

export const APP_VERSION = "1.0.0";

function programStatus(program, thisMonday) {
  const first = programFirstMonday(program);
  const last = programLastMonday(program);
  if (thisMonday < first) return `Starts ${fmtDate(program.start)}`;
  if (thisMonday > last) return `Ended ${fmtDate(addDays(last, 6))}`;
  return `Week ${diffDays(thisMonday, first) / 7 + 1} of ${program.weeks} now`;
}

export function render() {
  const state = getState();
  const thisMonday = mondayOf(todayISO());
  const programs = [...state.programs].sort((a, b) => (a.start < b.start ? 1 : -1));
  const lastBackup = getPref("lastBackup");
  return `
    <header class="page-head">
      <div class="page-head__text"><h1 class="page-title">Settings</h1></div>
    </header>

    <section class="block">
      <header class="meal__head">
        <h2 class="meal__name">Programs</h2><span class="meal__total"></span>
        <button class="add-btn" data-action="add-program">${icon("plus", 18)}<span>New program</span></button>
      </header>
      ${programs.length ? programs.map((program) => `
        <button class="item" data-action="edit-program" data-id="${esc(program.id)}">
          <span class="item__text"><span class="item__name">${esc(program.name)}</span>
            <span class="item__detail">${fmtDate(program.start)}, ${program.weeks} weeks</span></span>
          <span class="item__kcal item__kcal--note">${programStatus(program, thisMonday)}</span>
        </button>`).join("") : '<p class="empty">A program is a start date and a length, such as 8 or 12 weeks. It numbers the weeks on the Week page. You can change it at any time without losing anything you logged.</p>'}
    </section>

    <section class="block">
      <h2 class="meal__name">Backup</h2>
      <p class="hint">Everything is kept on this phone only. Save a backup file now and then, to Files or OneDrive, so a lost or reset phone does not take your log with it.</p>
      <p class="hint">${lastBackup ? `Last backup saved ${fmtDate(lastBackup)}.` : "No backup saved yet."}</p>
      <div class="btn-row">
        <button class="btn btn--primary" data-action="save-backup">Save backup</button>
        <button class="btn btn--ghost" data-action="import-backup">Import backup</button>
      </div>
    </section>

    <section class="block">
      <h2 class="meal__name">Erase</h2>
      <p class="hint">Removes every day, food, recipe and program from this phone.</p>
      <button class="btn btn--danger" data-action="erase">Erase all data</button>
    </section>

    <p class="version">Caltrack ${APP_VERSION}</p>`;
}

export async function importBackup() {
  let next;
  try {
    next = await pickBackupFile();
  } catch (error) {
    toast(error.message, { tone: "error" });
    return;
  }
  if (!next) return;
  if (getState()) {
    const sure = await confirmSheet({
      title: "Replace everything with this backup?",
      body: `The file holds ${Object.keys(next.days).length} days, ${next.foods.length} foods and ${next.recipes.length} recipes. What is on this phone now is replaced.`,
      confirmLabel: "Replace with backup",
      danger: true,
    });
    if (!sure) return;
  }
  if (replaceAll(next)) toast("Backup imported");
}

/** Replaces all data, and says so when the phone could not store it. Nothing is changed in that case. */
export function replaceAll(next) {
  try {
    replaceState(next);
    return true;
  } catch (error) {
    console.error("Could not store the data", error);
    toast("This phone could not store that. Nothing was changed.", { tone: "error" });
    return false;
  }
}

export const actions = {
  "add-program": () => openProgramEditor(null),
  "edit-program": (el) => {
    const program = getState().programs.find((entry) => entry.id === el.dataset.id);
    if (program) openProgramEditor(program);
  },
  "save-backup": async (_el, { rerender }) => {
    const outcome = await exportBackup(getState());
    if (outcome === "cancelled") return;
    setPref("lastBackup", todayISO());
    toast("Backup saved");
    rerender();
  },
  "import-backup": importBackup,
  erase: async () => {
    const sure = await confirmSheet({
      title: "Erase all data?",
      body: "Every day, food, recipe and program is removed from this phone. A backup file you saved earlier is not touched.",
      confirmLabel: "Erase all data",
      danger: true,
    });
    if (sure) replaceAll(null);
  },
};
