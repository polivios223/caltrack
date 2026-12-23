// Programs, sync, backup and erase.

import { UNDO } from "../ui/parts.js";
import { exportBackup, pickBackupFile } from "../backup.js";
import { programFirstMonday, programLastMonday } from "../calc.js";
import { addDays, diffDays, fmtDate, mondayOf, todayISO } from "../format.js";
import { openProgramEditor } from "../sheets/editors.js";
import { formatWhen, openSyncSheet } from "../sheets/sync-sheet.js";
import { disconnect, getSafetyCopy, getSyncInfo, restoreSafetyCopy, syncNow } from "../sync/engine.js";
import { getPref, getState, replaceState, setPref } from "../store.js";
import { esc, icon, toast } from "../ui/dom.js";
import { confirmSheet } from "../ui/sheet.js";

export const APP_VERSION = "2.0.1";

/** The state of sync in a word or two, and the sentence that explains it when one is needed. */
function syncStatus(info) {
  if (info.phase === "syncing") return { word: "Syncing…", line: "" };
  if (info.phase === "offline") return { word: "Offline", line: "No connection. Changes are saved here and sync when you are back online." };
  if (info.phase === "error") return { word: "Needs attention", line: info.message, error: true };
  if (info.pending) return { word: "Waiting", line: "Changes waiting to sync." };
  return { word: info.syncedAt ? "Up to date" : "Connected", line: "" };
}

/** Offered after sync has replaced this device's data with a newer version from elsewhere. */
function restoreButton() {
  const copy = getSafetyCopy();
  if (!copy) return "";
  return `
    <p class="hint">Sync replaced what this device had on ${esc(formatWhen(copy.savedAt))} (${copy.days} days, ${copy.foods} foods, ${copy.options} meal options). That version was set aside.</p>
    <button class="btn btn--ghost" data-action="sync-restore">Restore previous version</button>`;
}

function syncSection() {
  const info = getSyncInfo();
  if (!info.connected) {
    return `
      <p class="hint">See the same log on your phone and computer. It is kept in one file in a private GitHub repository of yours, and each device updates it by itself.</p>
      <div class="btn-row"><button class="btn btn--primary" data-action="sync-connect">Connect sync</button></div>
      ${restoreButton()}`;
  }
  const status = syncStatus(info);
  return `
    <div class="sync-top">
      <p class="sync-repo">${esc(info.repo)}</p>
      <span class="status-pill${status.error ? " status-pill--error" : ""}" aria-live="polite">${esc(status.word)}</span>
    </div>
    <p class="hint">${info.encrypted ? "Encrypted with your passphrase." : "Private repository, not encrypted."}</p>
    ${status.line ? `<p class="hint${status.error ? " form-error" : ""}" role="${status.error ? "alert" : "status"}">${esc(status.line)}</p>` : ""}
    <p class="kv"><span>Last synced</span><span class="num">${info.syncedAt ? esc(formatWhen(info.syncedAt)) : "Not yet"}</span></p>
    <div class="btn-row">
      <button class="btn btn--primary" data-action="sync-now" ${info.phase === "syncing" ? "disabled" : ""}>Sync now</button>
      <button class="btn btn--ghost" data-action="sync-disconnect">Disconnect</button>
    </div>
    ${restoreButton()}`;
}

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
      <div class="page-head__nav">${UNDO}</div>
    </header>

    <section class="block">
      <h2 class="block__title">Programs</h2>
      <p class="hint">A program is a start date and a length, such as 8 or 12 weeks. It numbers the weeks on the Week page. You can change it at any time without losing anything you logged.</p>
      ${programs.length ? `<div class="group">${programs.map((program) => `
        <button class="item" data-action="edit-program" data-id="${esc(program.id)}">
          <span class="item__text"><span class="item__name">${esc(program.name)}</span>
            <span class="item__detail">${fmtDate(program.start)}, ${program.weeks} weeks</span></span>
          <span class="item__kcal item__kcal--note">${programStatus(program, thisMonday)}</span>
        </button>`).join("")}</div>` : ""}
      <button class="glass-row glass-row--go" data-action="add-program"><span class="glass-row__main">${icon("plus", 18)}New program</span></button>
    </section>

    <section class="block">
      <h2 class="block__title">Sync</h2>
      ${syncSection()}
    </section>

    <section class="block">
      <h2 class="block__title">Backup</h2>
      <p class="hint">${getSyncInfo().connected ? "Sync keeps a copy in your repository. A backup file is an extra copy you hold yourself." : "Everything is kept on this device only. Connect sync, or save a backup file now and then, so a lost or reset phone does not take your log with it."}</p>
      <p class="glass-row"><span class="glass-row__main">${lastBackup ? `Last backup saved ${fmtDate(lastBackup)}` : "No backup saved yet"}</span></p>
      <div class="btn-row">
        <button class="btn btn--primary" data-action="save-backup">Save backup</button>
        <button class="btn btn--ghost" data-action="import-backup">Import backup</button>
      </div>
    </section>

    <section class="block">
      <h2 class="block__title">Erase</h2>
      <p class="hint">Removes every day, food, meal option and program from this device and disconnects sync here. The synced copy in your repository is not touched.</p>
      <button class="btn btn--danger" data-action="erase">Erase all data</button>
    </section>

    <p class="version">Version ${APP_VERSION}</p>`;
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
      body: `The file holds ${Object.keys(next.days).length} days, ${next.foods.length} foods and ${next.options.length} meal options. What is on this phone now is replaced.`,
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
  "sync-connect": (_el, { rerender }) => openSyncSheet(rerender),
  "sync-now": async () => {
    const outcome = await syncNow();
    if (outcome === "received") toast("Newer data loaded from sync");
    else if (outcome === "sent") toast("Changes synced");
    else if (outcome === "same") toast("Already up to date");
  },
  "sync-disconnect": async (_el, { rerender }) => {
    const sure = await confirmSheet({
      title: "Disconnect sync on this device?",
      body: "This device stops syncing and forgets the access key. Your log stays here, and the synced copy stays in your repository.",
      confirmLabel: "Disconnect",
    });
    if (!sure) return;
    disconnect();
    rerender();
  },
  "sync-restore": async () => {
    const sure = await confirmSheet({
      title: "Restore the previous version?",
      body: "What this device had before sync replaced it comes back, and what is here now is set aside instead, so you can switch back. If sync is connected, the restored version becomes the synced one.",
      confirmLabel: "Restore",
    });
    if (sure && restoreSafetyCopy()) toast("Previous version restored");
  },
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
      body: "Every day, food, meal option and program is removed from this device, and sync is disconnected here. The synced copy in your repository and any backup file are not touched.",
      confirmLabel: "Erase all data",
      danger: true,
    });
    if (!sure) return;
    // Disconnect first, or the erased state would be seen as "no data here" and filled again from the repository.
    disconnect();
    replaceAll(null);
  },
};
