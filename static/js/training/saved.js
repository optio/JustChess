/**
 * Saved positions tab on the Training page (2026-11-26, intent saved-positions).
 *
 *   registerTab(SAVED_TAB)                 the hub tab "Saved" (FR3.1)
 *   SAVED_TAB.load(context)                rows for the hub; context carries
 *     positionsApi   createApi() instance (listPositions, renamePosition, deletePosition, startPosition)
 *     reload()       reloads this tab (the hub passes it)
 *     onStarted(answer)   a game was started: { code, token, slot, colour }
 *     getLevel()     the last computer level used (default "casual")
 *     doc            the document the dialogs open in
 *
 * Each row offers Watch the computer, Play the computer, Play a friend, Rename and
 * Delete. Starting asks for a colour, with the colour the player had when saving
 * preselected and marked "recommended" (FR4.1), and a computer level for the
 * computer and watch games. Delete asks first in a styled dialog (FR3.4).
 *
 * The helpers above the dialogs are pure (no DOM), so they run in Node tests.
 */

import { LEVELS, LEVEL_NAMES } from "../computer.js";

export const SAVED_TAB_ID = "saved";
export const EMPTY_NOTE = "No saved positions yet. In any game, press “Save position” to keep the board for training here.";
export const COLOURS = Object.freeze(["white", "black", "random"]);
export const ACTIONS = Object.freeze([
  Object.freeze({ key: "watch", label: "Watch the computer", kind: "start" }),
  Object.freeze({ key: "computer", label: "Play the computer", kind: "start" }),
  Object.freeze({ key: "friend", label: "Play a friend", kind: "start" }),
  Object.freeze({ key: "rename", label: "Rename", kind: "quiet" }),
  Object.freeze({ key: "delete", label: "Delete", kind: "quiet" }),
]);
const START_TITLES = { watch: "Watch the computer", computer: "Play the computer", friend: "Play a friend" };

function capital(word) {
  return word ? word[0].toUpperCase() + word.slice(1) : "";
}

/** "White to move · vs the computer (Club) · 26 Nov" */
export function positionSubtitle(position, locale = "en-GB") {
  const parts = [`${capital(position.sideToMove)} to move`];
  if (position.opponent) parts.push(`vs ${position.opponent}`);
  if (Number.isFinite(position.createdAt)) {
    parts.push(new Date(position.createdAt * 1000).toLocaleDateString(locale, { day: "numeric", month: "short" }));
  }
  return parts.join(" · ");
}

/** FR4.1: the colour preselected in the start dialog (the colour the player had when saving). */
export function recommendedColour(position) {
  return position && (position.colour === "white" || position.colour === "black") ? position.colour : "white";
}

/** The hub rows for a list of positions; ``handle(key, position)`` runs a row action. */
export function savedRows(positions, handle) {
  return positions.map((position) => ({
    id: position.id,
    title: position.name,
    subtitle: positionSubtitle(position),
    done: false,
    actions: ACTIONS.map((action) => ({
      key: action.key, label: action.label, kind: action.kind, onAction: () => handle(action.key, position),
    })),
  }));
}

export function countText(count) {
  return count === 1 ? "1 saved position" : `${count} saved positions`;
}

// --- dialogs (DOM) -------------------------------------------------------------

function make(doc, tag, attributes = {}, text) {
  const node = doc.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name === "className") node.className = value;
    else node.setAttribute(name, value);
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function openDialog(doc, build) {
  return new Promise((resolve) => {
    const dialog = make(doc, "dialog", { className: "share-dialog saved-dialog" });
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };
    build(dialog, finish);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish(null);
    });
    doc.body.append(dialog);
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    const first = dialog.querySelector("[data-autofocus]") || dialog.querySelector("input, button");
    if (first) first.focus();
  });
}

function radioGroup(doc, { legend, name, options, selected, testid }) {
  const group = make(doc, "fieldset", { className: "computer-group", "data-testid": testid });
  group.append(make(doc, "legend", {}, legend));
  for (const option of options) {
    const id = `${name}-${option.value}`;
    const label = make(doc, "label", { className: "computer-choice", for: id });
    const input = make(doc, "input", { type: "radio", name, id, value: option.value, "data-testid": id });
    if (option.value === selected) {
      input.checked = true;
      input.setAttribute("data-autofocus", "");
    }
    label.append(input, make(doc, "span", {}, option.label));
    group.append(label);
  }
  return group;
}

/** FR4.1: { colour, level } or null when cancelled. */
export function openStartDialog(doc, { kind, position, level = "casual" }) {
  const recommended = recommendedColour(position);
  return openDialog(doc, (dialog, finish) => {
    dialog.setAttribute("aria-labelledby", "saved-start-title");
    dialog.setAttribute("data-testid", "saved-start-dialog");
    dialog.append(make(doc, "h2", { id: "saved-start-title", className: "share-title" }, START_TITLES[kind]));
    dialog.append(make(doc, "p", { className: "t-small t-muted" }, position.name));
    const groups = [];
    if (kind !== "watch") {
      groups.push(radioGroup(doc, {
        legend: "Your colour", name: "saved-colour", selected: recommended, testid: "saved-colour-choices",
        options: COLOURS.map((value) => ({
          value, label: value === recommended ? `${capital(value)} (recommended: your colour when you saved it)` : capital(value),
        })),
      }));
    }
    if (kind !== "friend") {
      groups.push(radioGroup(doc, {
        legend: "Computer level", name: "saved-level", selected: LEVELS.includes(level) ? level : "casual", testid: "saved-level-choices",
        options: LEVELS.map((value) => ({ value, label: LEVEL_NAMES[value] || capital(value) })),
      }));
    }
    const buttons = make(doc, "div", { className: "share-actions" });
    const cancel = make(doc, "button", { className: "btn btn-secondary", type: "button", "data-testid": "saved-start-cancel" }, "Cancel");
    const go = make(doc, "button", { className: "btn btn-primary", type: "button", "data-testid": "saved-start-go" },
      kind === "watch" ? "Watch" : "Play");
    buttons.append(cancel, go);
    dialog.append(...groups, buttons);
    cancel.addEventListener("click", () => finish(null));
    go.addEventListener("click", () => {
      const colour = kind === "watch" ? recommended : dialog.querySelector("input[name=saved-colour]:checked")?.value || recommended;
      const chosenLevel = kind === "friend" ? null : dialog.querySelector("input[name=saved-level]:checked")?.value || "casual";
      finish({ colour, level: chosenLevel });
    });
  });
}

/** FR3.3: the new name, or null when cancelled. */
export function openRenameDialog(doc, name) {
  return openDialog(doc, (dialog, finish) => {
    dialog.setAttribute("aria-labelledby", "saved-rename-title");
    dialog.setAttribute("data-testid", "saved-rename-dialog");
    dialog.append(make(doc, "h2", { id: "saved-rename-title", className: "share-title" }, "Rename position"));
    const label = make(doc, "label", { for: "saved-rename-field" }, "Name");
    const field = make(doc, "input", {
      id: "saved-rename-field", className: "link-field", type: "text", maxlength: "60", "data-testid": "saved-rename-field", "data-autofocus": "",
    });
    field.value = name;
    const buttons = make(doc, "div", { className: "share-actions" });
    const cancel = make(doc, "button", { className: "btn btn-secondary", type: "button", "data-testid": "saved-rename-cancel" }, "Cancel");
    const save = make(doc, "button", { className: "btn btn-primary", type: "button", "data-testid": "saved-rename-save" }, "Save");
    buttons.append(cancel, save);
    dialog.append(label, field, buttons);
    cancel.addEventListener("click", () => finish(null));
    save.addEventListener("click", () => finish(field.value));
    field.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish(field.value);
      }
    });
  });
}

/** FR3.4: true to delete. */
export function openDeleteDialog(doc, name) {
  return openDialog(doc, (dialog, finish) => {
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-labelledby", "saved-delete-title");
    dialog.setAttribute("aria-describedby", "saved-delete-text");
    dialog.setAttribute("data-testid", "saved-delete-dialog");
    dialog.append(make(doc, "h2", { id: "saved-delete-title", className: "share-title" }, "Delete this saved position?"));
    dialog.append(make(doc, "p", { id: "saved-delete-text" }, `“${name}” will be removed from every device. Games already started from it keep going.`));
    const buttons = make(doc, "div", { className: "share-actions" });
    const keep = make(doc, "button", { className: "btn btn-secondary", type: "button", "data-testid": "saved-delete-cancel", "data-autofocus": "" }, "Keep it");
    const remove = make(doc, "button", { className: "btn btn-primary", type: "button", "data-testid": "saved-delete-confirm" }, "Delete");
    buttons.append(keep, remove);
    dialog.append(buttons);
    keep.addEventListener("click", () => finish(false));
    remove.addEventListener("click", () => finish(true));
  });
}

// --- the tab -------------------------------------------------------------------

export async function savedLoader({
  positionsApi, signal, reload = () => {}, onStarted = () => {}, onMessage = () => {}, getLevel = () => "casual",
  doc = globalThis.document,
} = {}) {
  if (!positionsApi) return { rows: [], solved: 0, total: 0, note: EMPTY_NOTE };
  const answer = await positionsApi.listPositions({ signal });
  if (signal && signal.aborted) return { aborted: true, rows: [], solved: 0, total: 0 };
  if (!answer.ok) return { error: answer.message || "Your saved positions could not be loaded.", rows: [], solved: 0, total: 0 };
  const positions = Array.isArray(answer.data.positions) ? answer.data.positions : [];

  async function handle(key, position) {
    if (key === "rename") {
      const name = await openRenameDialog(doc, position.name);
      if (name === null) return;
      const renamed = await positionsApi.renamePosition(position.id, name);
      if (!renamed.ok) onMessage(renamed.message);
      reload();
      return;
    }
    if (key === "delete") {
      if (!(await openDeleteDialog(doc, position.name))) return;
      const deleted = await positionsApi.deletePosition(position.id);
      if (!deleted.ok) onMessage(deleted.message);
      reload();
      return;
    }
    const choice = await openStartDialog(doc, { kind: key, position, level: getLevel() });
    if (!choice) return;
    const started = await positionsApi.startPosition(position.id, key, choice.level, choice.colour);
    if (started.ok) onStarted(started.data, key, choice.level);
    else onMessage(started.message);
  }

  return {
    rows: savedRows(positions, handle),
    solved: 0,
    total: positions.length,
    countText: String(positions.length),
    note: positions.length ? countText(positions.length) : EMPTY_NOTE,
  };
}

export const SAVED_TAB = Object.freeze({ id: SAVED_TAB_ID, label: "Saved", order: 60, load: savedLoader });
