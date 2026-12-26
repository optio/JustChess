/**
 * JustChess blunder tip (U4 BR3.2, BR3.3, NFR6; a tip beside the board since
 * 2026-12-26, before that a modal dialog over it). The DOM half of the blunder
 * warning; the text and the hook logic are in ../blunder.js. The board stays in
 * view, with the danger drawn on it (board.js `danger`, dangerOf in blunder.js).
 *
 *   const tip = createBlunderTip({ doc = document })
 *   tip.element                  the game screen places it (screens/game.js placeTip)
 *   tip.open(text, { version, game, returnFocus }) -> Promise<"confirm" | "cancel" | "superseded">
 *       text: { title, body, confirmLabel, cancelLabel } from dialogText().
 *       version, game: the snapshot the move was made on.
 *       returnFocus(): called when the tip closes (app.js focuses the move's
 *       from-square on the board).
 *   tip.supersede(snapshot)   a newer snapshot (another game, or a higher version)
 *                             closes an open tip with "superseded"
 *   tip.cancel()              as "Choose another move" (a tap on the board does this)
 *   tip.close()               closes an open tip with "superseded" (leaving the room)
 *   tip.isOpen
 *
 * Accessibility: role="alertdialog", not modal, labelled by the title and
 * described by the body. Focus starts on "Choose another move" (the safe
 * default); Escape cancels from anywhere on the page, caught in the capture
 * phase and stopped there, so nothing else acts on it. Buttons are at least
 * 44 px high (styles in static/css/app.css).
 */

import { CHOICES } from "../blunder.js";

function make(doc, tag, attributes = {}) {
  const node = doc.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name === "className") node.className = value;
    else node.setAttribute(name, value);
  }
  return node;
}

function validText(text) {
  return Boolean(text) && ["title", "body", "confirmLabel", "cancelLabel"].every((key) => typeof text[key] === "string" && text[key]);
}

export function createBlunderTip({ doc = document } = {}) {
  const element = make(doc, "div", {
    className: "blunder-tip",
    role: "alertdialog",
    "aria-labelledby": "blunder-title",
    "aria-describedby": "blunder-body",
    "data-testid": "blunder-tip",
  });
  element.hidden = true;
  const title = make(doc, "h2", { className: "blunder-title", id: "blunder-title", "data-testid": "blunder-title" });
  const body = make(doc, "p", { className: "blunder-body", id: "blunder-body", "data-testid": "blunder-body" });
  const actions = make(doc, "div", { className: "blunder-actions" });
  const cancel = make(doc, "button", { className: "btn btn-primary", type: "button", "data-testid": "blunder-cancel" });
  const confirm = make(doc, "button", { className: "btn btn-secondary", type: "button", "data-testid": "blunder-confirm" });
  actions.append(cancel, confirm);
  element.append(title, body, actions);

  let current = null; // { resolve, version, game, returnFocus }

  function finish(choice) {
    if (!current) return;
    const { resolve, returnFocus } = current;
    current = null;
    element.hidden = true;
    doc.removeEventListener("keydown", onKeydown, true);
    if (typeof returnFocus === "function") {
      try {
        returnFocus();
      } catch (error) {
        console.error("JustChess: focus could not return to the board", error);
      }
    }
    resolve(choice);
  }

  function onKeydown(event) {
    if (!current || event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finish(CHOICES.cancel);
  }

  cancel.addEventListener("click", () => finish(CHOICES.cancel));
  confirm.addEventListener("click", () => finish(CHOICES.confirm));

  return {
    element,
    open(text, { version = null, game = null, returnFocus = null } = {}) {
      if (!validText(text)) return Promise.reject(new TypeError("the blunder tip needs a title, a body and two labels"));
      finish(CHOICES.superseded); // a tip still open belongs to an older move
      title.textContent = text.title;
      body.textContent = text.body;
      cancel.textContent = text.cancelLabel;
      confirm.textContent = text.confirmLabel;
      return new Promise((resolve) => {
        current = { resolve, version, game, returnFocus };
        element.hidden = false;
        doc.addEventListener("keydown", onKeydown, true);
        cancel.focus({ preventScroll: true });
      });
    },
    supersede(snapshot) {
      if (!current || !snapshot || typeof snapshot.version !== "number") return;
      const otherGame = current.game !== null && snapshot.game !== current.game;
      const newer = current.version !== null && snapshot.version > current.version;
      if (otherGame || newer) finish(CHOICES.superseded);
    },
    cancel() {
      finish(CHOICES.cancel);
    },
    close() {
      finish(CHOICES.superseded);
    },
    get isOpen() {
      return current !== null;
    },
  };
}
