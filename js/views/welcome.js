// First start: nothing saved on this device yet.

import { emptyState } from "../model.js";
import { getLoadError } from "../store.js";
import { openSyncSheet } from "../sheets/sync-sheet.js";
import { importBackup, replaceAll } from "./settings.js";

export function render() {
  const damaged = getLoadError()
    ? '<p class="form-error" role="alert">The data saved on this phone could not be read. It has been left untouched. Import a backup to carry on.</p>'
    : "";
  return `
    <div class="welcome">
      <h1 class="welcome__title">Caltrack</h1>
      <p class="welcome__text">A week to a page: weight, calories in, calories burnt and the deficit for each day, with your waist every Monday.</p>
      ${damaged}
      <button class="btn btn--primary btn--wide" data-action="import">Import a backup or starter file</button>
      <button class="btn btn--ghost btn--wide" data-action="sync-connect">Connect to synced data</button>
      ${getLoadError() ? "" : '<button class="btn btn--ghost btn--wide" data-action="start">Start with an empty log</button>'}
      <p class="hint">Everything you enter stays on this device unless you connect sync.</p>
    </div>`;
}

export const actions = {
  import: importBackup,
  "sync-connect": () => openSyncSheet(),
  start: () => replaceAll(emptyState()),
};
