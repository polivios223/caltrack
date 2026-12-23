// Connecting this device to the private repository that holds the synced data.

import { connect, prepareConnection } from "../sync/engine.js";
import { esc, toast } from "../ui/dom.js";
import { closeSheet, openSheet, refreshSheet } from "../ui/sheet.js";

export const formatWhen = (iso) => (iso
  ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  : "an unknown time");

const NO_HELP = 'autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"';

/** `onDone` runs after a successful connection, so the screen underneath can show the new status. */
export function openSyncSheet(onDone) {
  const form = { repo: "", token: "", passphrase: "" };
  let error = "";
  let busy = false;
  let choice = null; // what the repository holds, when both it and this device have data

  const fail = (failure) => {
    busy = false;
    error = failure.message;
    refreshSheet();
  };

  const finish = async (keep) => {
    busy = true;
    error = "";
    refreshSheet();
    try {
      const outcome = await connect(form, keep);
      busy = false;
      closeSheet();
      onDone?.();
      toast(outcome === "received" ? "Connected. Synced data loaded." : "Connected. This device's data is now synced.");
    } catch (failure) {
      fail(failure);
    }
  };

  const check = async () => {
    if (busy) return;
    busy = true;
    error = "";
    refreshSheet();
    try {
      const found = await prepareConnection(form);
      if (found.needsChoice) {
        busy = false;
        choice = found.remote;
        refreshSheet();
        return;
      }
      await finish(found.remote ? "synced" : "device");
    } catch (failure) {
      fail(failure);
    }
  };

  const errorLine = () => (error ? `<p class="form-error" role="alert">${esc(error)}</p>` : "");

  const formView = () => `
    <p class="sheet__text">Your log is kept in one file in a private GitHub repository of yours. This device needs the repository name and an access key that can only reach that repository.</p>
    <label class="field field--first"><span class="field__label">Repository</span>
      <input class="field__input" type="text" name="repo" value="${esc(form.repo)}" placeholder="username/caltrack-data" ${NO_HELP}></label>
    <label class="field"><span class="field__label">Access key</span>
      <input class="field__input" type="password" name="token" value="${esc(form.token)}" placeholder="github_pat_…" ${NO_HELP}></label>
    <label class="field"><span class="field__label">Passphrase (optional)</span>
      <input class="field__input" type="password" name="passphrase" value="${esc(form.passphrase)}" placeholder="Leave empty for no encryption" ${NO_HELP}></label>
    <p class="hint">With a passphrase the file is encrypted before it leaves this device. Use the same one on every device. If you forget it, the synced copy cannot be read; the data on your devices is not affected.</p>
    ${errorLine()}
    <button class="btn btn--primary btn--wide" data-action="check" data-primary ${busy ? "disabled" : ""}>${busy ? "Connecting…" : "Connect"}</button>`;

  const choiceView = () => `
    <p class="sheet__text">Both this device and the repository already have data. Which one do you want to keep?</p>
    <p class="hint">Synced data: ${choice.days} days, ${choice.foods} foods and ${choice.options} meal options, saved ${esc(formatWhen(choice.savedAt))}.</p>
    ${errorLine()}
    <button class="btn btn--primary btn--wide" data-action="keep-synced" ${busy ? "disabled" : ""}>Use the synced data here</button>
    <button class="btn btn--ghost btn--wide" data-action="keep-device" ${busy ? "disabled" : ""}>Replace it with this device's data</button>
    <p class="hint">The data that is not kept is replaced. A copy of what was on this device is set aside in case you need it.</p>`;

  openSheet({
    title: "Connect sync",
    tall: true,
    render: () => (choice ? choiceView() : formView()),
    // While a connection is being made the sheet must stay, or its result would land nowhere.
    isBusy: () => busy,
    actions: {
      check,
      "keep-synced": () => finish("synced"),
      "keep-device": () => finish("device"),
    },
    onInput: (el) => {
      if (Object.hasOwn(form, el.name)) form[el.name] = el.name === "passphrase" ? el.value : el.value.trim();
    },
  });
}
