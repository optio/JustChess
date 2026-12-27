/**
 * JustChess game view (U3): the board (U2), players line, status, claim
 * buttons, notices, Game settings sheet (U2 panel plus the continue-link row),
 * scoresheet, room score and the lessons drawer. Every value it shows comes
 * from a view model (view-model.js); it never reads a snapshot itself.
 *
 *   const game = createGameScreen(container, deps)
 *   game.render(view, { endPhase })
 *   game.renderJoining(code)
 *   game.flash(message)          the server's refusal under the status for 4 s (BR3.3)
 *   game.showBanner(show)        "Your move in the game. Back to the board" (BR3.8)
 *   game.drawerOpen              is the lessons drawer open
 *   game.board, game.boardRoot, game.resultCell, game.overlay, game.lessonsMount
 *   game.notifyBanner            U5's banner slot under the status (filled by notifications.js)
 *   game.destroy()
 *
 * deps: { settings, onMove(uci), onClaimDraw(), onClaimWin(), onStartNew(),
 *         onPlayAgain(), onShareResult(), onShareLink(),
 *         onContinueLink() -> Promise<{ ok, url?, message? }>,
 *         onCopy(text) -> Promise<"copied" | "field">, notificationsHook,
 *         lessonsMount(element) -> { destroy() } | void }
 *
 * Lessons drawer (U6 hook contract): deps.lessonsMount is called once, on the
 * first toggle that opens the drawer, with the drawer's mount element. Its
 * handle is kept, survives closing the drawer, and is destroyed by destroy().
 *
 * Board updates send only what changed. The fen is sent only when it differs
 * from the last one sent, so a snapshot that only changes presence never
 * answers (and so reverts) a move the board is still waiting on.
 * endPhase: null (no end shown), "sequence" (the win sequence owns the result
 * cell and the overlay stays closed) or "shown".
 *
 * P2 U1: the captured row (BR1.6) sits under the status line. It is derived
 * from the scoresheet's move list with captures.js, plus the player's own move
 * while the server has not answered: that pending capture joins the row when the
 * board's capture copy ends (onCaptureShown), and leaves it without a fade when
 * the move is refused (game.board.reject()).
 *
 * P2 U3 (BR4.1): pass-along controls from view.passAlong ("Play here while
 * waiting", "Wait for a friend instead" and the practice note), and seat A's
 * join-request banner from view.joinRequest above the status: role="alert",
 * "Someone wants to join as <colour> … Expires in m:ss", refreshed once a
 * minute and hidden at zero, with Accept and Decline. Extra deps:
 * onEnterPassAlong(), onLeavePassAlong(), onAnswerRequest(accept, choice?).
 *
 * 2026-11-23: in an online room the banner is for a watcher who asks to play and,
 * instead of Accept, offers "Give them <opponent colour> (replaces your opponent)",
 * "Give them <my colour>, I'll play <other>" and "Give them <my colour>, I'll
 * watch" (choice "opponent" | "switch" | "watch"). A watcher sees "Ask to play"
 * (deps.onAskTakeover) from view.takeover and the line about their request.
 *   game.renderJoiner(text)      the joiner's waiting or answer text, with
 *                                "Back to your games" (deps.onBackToGames) unless waiting
 *
 * P2 U4 (BR8.2): from view.computer, a row with Take back, Hint and Resign
 * (each shown and enabled as computer.js controlsFor says), "The computer
 * didn't answer." with Try again (view.computer.noAnswer), and the hint arrow
 * over the board (view.computer.hint, cleared by the next move, a takeback or
 * a new version). Resign opens an in-page confirm (role="alertdialog") with
 * "Resign" and "Keep playing"; Escape or "Keep playing" closes it and focus
 * goes back to the Resign button. The score line is view.score.line. Extra
 * deps: onTakeback(), onHint(), onResign() (after the confirm), onComputerRetry().
 *
 * Issue #2: "Play the computer instead" (data-testid computer-instead) sits
 * beside "Claim win (opponent left)" and shows under the same condition
 * (view.claims.computerInstead). It opens the difficulty dialog with its own
 * title and text and calls deps.onReplaceLeftOpponent(level); Cancel changes
 * nothing. After the switch the stand-in's stop button reads "Stop the computer"
 * (view.passAlong.stopLabel).
 */

import { createBoard } from "../board/board.js";
import { busyClick, isBusy, runBusy } from "../busy.js";
import { parseUci } from "../board/geometry.js";
import { createHintArrow } from "../board/hint-arrow.js";
import { captureLabel, capturedPieces } from "../captures.js";
import { LEVELS, LEVEL_NAMES, NO_ANSWER_TEXT, RESIGN_QUESTION } from "../computer.js";
import { BANNER_REFRESH_MS, PRACTICE_NOTE, WAIT_LABEL, bannerText, requestDeadline, takeoverBannerText, takeoverChoices } from "../pass-along.js";
import { renderSettingsPanel } from "../settings-panel.js";
import { STATUS_TEXT } from "../view-model.js";
import { createOverlay } from "./overlay.js";

export const FLASH_MS = 4000;
export const PHONE_ROWS = 6;
export const BANNER_TEXT = "Your move in the game. Back to the board";
export const CONTINUE_WARNING = "Anyone with this link can play your side. Don't share it.";
export const CONTINUE_FAILED = "Couldn't make a link. Try again.";
export const SAVING_STATUS = Object.freeze({ text: "Saving your move…", sub: null, tone: "surface", dot: "saving" });
/** While the blunder tip asks. */
export const CHOOSING_STATUS = Object.freeze({ text: "Play this move?", sub: null, tone: "surface", dot: null });

function make(tag, attributes = {}, text) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name === "className") node.className = value;
    else node.setAttribute(name, value);
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function sameList(a, b) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function playsLine(name, colour) {
  return `${name} ${name === "You" || name.startsWith("You (") ? "play" : "plays"} ${colour}`;
}

const PIECE_PATH = "/static/pieces/cburnett/";

function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function plyCount(rows) {
  return rows.reduce((n, row) => n + (row.white ? 1 : 0) + (row.black ? 1 : 0), 0);
}

/** Indexes in `next` holding a piece that `previous` did not have (a multiset difference). */
function addedIndexes(previous, next) {
  const left = {};
  for (const letter of previous) left[letter] = (left[letter] || 0) + 1;
  const added = new Set();
  next.forEach((letter, index) => {
    if (left[letter]) left[letter] -= 1;
    else added.add(index);
  });
  return added;
}

/**
 * P2 U1, BR1.6: the captured row under the status line. Two lines ("you" and
 * "your opponent" for a seat, White and Black for a watcher), each a list of
 * piece glyphs with an accessible label. paint() redraws from the move list
 * (plus the player's pending move); fade is "none", "settle" (the 200 ms
 * fade-in at once) or "after-capture" (the same fade, waiting for the board's
 * 260 ms capture copy first). Under reduced motion nothing fades.
 */
function buildCapturedRow() {
  const root = make("div", { className: "captured", "data-testid": "captured" });
  const lines = ["top", "bottom"].map((which) => {
    const line = make("div", { className: "captured-line", role: "img", "data-testid": `captured-${which}` });
    const title = make("span", { className: "captured-title", "aria-hidden": "true" }, "Captured");
    const pieces = make("span", { className: "captured-pieces", "aria-hidden": "true" });
    line.append(title, pieces);
    root.append(line);
    return { line, pieces };
  });
  root.hidden = true;
  let last = null; // { top: letters[], bottom: letters[] }

  function fill({ line, pieces }, letters, owner, newIndexes, fade) {
    line.setAttribute("aria-label", captureLabel(letters, owner));
    pieces.replaceChildren(...letters.map((letter, index) => {
      const colour = letter === letter.toUpperCase() ? "w" : "b";
      const img = make("img", {
        className: `captured-piece${colour === "b" ? " is-black" : ""}`, src: `${PIECE_PATH}${colour}${letter.toUpperCase()}.svg`, alt: "",
      });
      if (newIndexes.has(index)) img.classList.add("is-new", ...(fade === "after-capture" ? ["is-waiting"] : []));
      return img;
    }));
  }

  return {
    root,
    paint({ rows, pending, seat, colour }, fade) {
      let lists;
      try {
        lists = capturedPieces(rows, pending ? parseUci(pending) : null);
      } catch (error) {
        console.error("JustChess: the captured pieces could not be worked out from the move list", error);
        root.hidden = true;
        last = null;
        return;
      }
      const mine = colour === "black" ? lists.byBlack : lists.byWhite;
      const theirs = colour === "black" ? lists.byWhite : lists.byBlack;
      const next = seat ? { top: mine, bottom: theirs } : { top: lists.byWhite, bottom: lists.byBlack };
      const owners = seat ? ["you", "opponent"] : ["white", "black"];
      const animate = fade !== "none" && last !== null && !prefersReducedMotion();
      fill(lines[0], next.top, owners[0], animate ? addedIndexes(last.top, next.top) : new Set(), fade);
      fill(lines[1], next.bottom, owners[1], animate ? addedIndexes(last.bottom, next.bottom) : new Set(), fade);
      root.hidden = next.top.length === 0 && next.bottom.length === 0; // nothing taken yet: no empty row
      last = next;
    },
    reset() {
      root.hidden = true;
      last = null;
      lines.forEach(({ pieces }) => pieces.replaceChildren());
    },
  };
}

export const LEVEL_DIALOG_TEXT = "The computer plays until your friend opens the invite link, then they take over from the current position.";
// Issue #2: the same dialog when the computer takes over from an opponent who left.
export const REPLACE_DIALOG_COPY = Object.freeze({
  title: "Play the computer instead",
  text: "The computer plays your opponent's side from the current position. Anyone with the game link, your friend too, can take it back. This game won't count toward the room score.",
});

/**
 * "Play the computer": a modal asking for the computer's difficulty first.
 * open(trigger) resolves with the chosen level, or null when cancelled
 * (Cancel, Escape or a click on the backdrop). The last choice comes from
 * deps.getComputerLevel and is preselected.
 */
function buildLevelDialog(getLevel) {
  const dialog = make("dialog", { className: "share-dialog level-dialog", "aria-labelledby": "level-title", "data-testid": "level-dialog" });
  const body = make("div", { className: "share-body" });
  const title = make("h2", { className: "share-title", id: "level-title" }, "Play the computer");
  const text = make("p", { className: "share-line" }, LEVEL_DIALOG_TEXT);
  const group = make("fieldset", { className: "computer-group", "data-testid": "level-choices" });
  group.append(make("legend", { className: "computer-legend" }, "Difficulty"));
  const options = make("div", { className: "computer-options" });
  for (const level of LEVELS) {
    const id = `level-choice-${level}`;
    const input = make("input", { type: "radio", name: "level-choice", id, value: level, "data-testid": id });
    const label = make("label", { className: "computer-option", for: id });
    label.append(input, make("span", {}, LEVEL_NAMES[level]));
    options.append(label);
  }
  group.append(options);
  const actions = make("div", { className: "share-actions level-actions" });
  const cancel = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "level-cancel" }, "Cancel");
  const play = make("button", { className: "btn btn-primary", type: "button", "data-testid": "level-play" }, "Play");
  actions.append(cancel, play);
  body.append(title, text, group, actions);
  dialog.append(body);
  let settle = null;
  let trigger = null;

  function finish(value) {
    if (dialog.open) dialog.close();
    if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
    const done = settle;
    settle = null;
    if (done) done(value);
  }

  cancel.addEventListener("click", () => finish(null));
  play.addEventListener("click", () => finish(group.querySelector("input:checked")?.value || null));
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); finish(null); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) finish(null); });

  return {
    element: dialog,
    /** copy: { title, text } for another use of the same choice (issue #2); the stand-in copy otherwise. */
    open(from, copy = null) {
      if (settle) return Promise.resolve(null);
      trigger = from;
      title.textContent = copy ? copy.title : "Play the computer";
      text.textContent = copy ? copy.text : LEVEL_DIALOG_TEXT;
      const wanted = LEVELS.includes(getLevel()) ? getLevel() : "casual";
      const checked = group.querySelector(`input[value="${wanted}"]`);
      checked.checked = true;
      if (!dialog.open) dialog.showModal();
      checked.focus({ preventScroll: true });
      return new Promise((resolve) => { settle = resolve; });
    },
    close() { finish(null); },
  };
}

/**
 * P2 U3: the waiting-room buttons under "Or instead:" and the practice note
 * (BR4.1, Screen 5), with "Play the computer" going through the difficulty
 * dialog. Switching colour is a link after the players line (see below).
 */
function buildPassAlongRow(call, levelDialog) {
  const row = make("div", { className: "pass-along", "data-testid": "pass-along" });
  const instead = make("p", { className: "pass-along-instead", "data-testid": "pass-along-instead" }, "Or instead:");
  const start = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "pass-along-start" }, "Play pass-along");
  const computer = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "stand-in-start" }, "Play the computer");
  const stop = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "pass-along-stop" }, "Wait for a friend instead");
  const note = make("p", { className: "t-small t-muted pass-along-note", "data-testid": "pass-along-note" }, PRACTICE_NOTE);
  row.append(instead, start, computer, stop, note);
  busyClick(start, () => call("onEnterPassAlong"));
  busyClick(computer, async () => {
    const level = await levelDialog.open(computer);
    if (level) await call("onPlayComputerWhileWaiting", level);
  });
  busyClick(stop, () => call("onLeavePassAlong"));
  return {
    row,
    render(controls) {
      start.hidden = !controls.playHere;
      computer.hidden = !controls.playComputer;
      instead.hidden = start.hidden && computer.hidden; // "Or instead:" above the alternatives to waiting
      stop.hidden = !controls.waitForFriend;
      stop.textContent = controls.stopLabel || WAIT_LABEL; // "Stop the computer" after it replaced a player who left
      note.hidden = !controls.practiceNote;
      note.textContent = controls.note || PRACTICE_NOTE;
      row.hidden = start.hidden && computer.hidden && stop.hidden && note.hidden;
    },
  };
}

/**
 * P2 U3: seat A's join-request banner (BR2.5, BR4.1, Screen 6). The deadline is
 * taken from expiresIn when a new request (a new expiresAt) first arrives; the
 * text refreshes once a minute and the banner hides itself when time runs out.
 */
function buildRequestBanner(call) {
  const root = make("div", { className: "join-request", role: "alert", "data-testid": "join-request-banner" });
  const text = make("p", { className: "join-request-text", "data-testid": "join-request-text" });
  const accept = make("button", { className: "btn btn-primary", type: "button", "data-testid": "join-request-accept" }, "Accept");
  // 2026-11-23: a watcher's takeover request offers three ways to accept instead of one.
  const choices = takeoverChoices("white").map(({ choice }) =>
    make("button", { className: "btn btn-primary", type: "button", "data-testid": `join-request-${choice}` }));
  const decline = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "join-request-decline" }, "Decline");
  const buttons = make("div", { className: "join-request-actions" });
  buttons.append(accept, ...choices, decline);
  root.append(text, buttons);
  root.hidden = true;
  const all = [accept, ...choices, decline];
  let current = null; // { kind, expiresAt, colour, deadline }
  let ranOut = null; // expiresAt of a request whose countdown reached zero here: never shown again
  let refreshTimer = null;
  let endTimer = null;

  function clearTimers() {
    if (refreshTimer !== null) clearInterval(refreshTimer);
    if (endTimer !== null) clearTimeout(endTimer);
    refreshTimer = endTimer = null;
  }

  function paint() {
    if (!current) return;
    const left = (current.deadline - Date.now()) / 1000;
    if (left <= 0) {
      runOut();
      return;
    }
    text.textContent = current.kind === "takeover" ? takeoverBannerText(left) : bannerText(current.colour, left);
  }

  function hide() {
    clearTimers();
    current = null;
    root.hidden = true;
  }

  function runOut() {
    if (current) ranOut = current.expiresAt;
    hide();
  }

  async function answer(button, acceptIt, choice = null) {
    if (all.some(isBusy)) return;
    for (const item of all) item.disabled = true;
    try {
      await runBusy(button, () => call("onAnswerRequest", acceptIt, choice));
    } finally {
      for (const item of all) item.disabled = false;
    }
  }

  accept.addEventListener("click", () => answer(accept, true));
  choices.forEach((button, index) => {
    button.addEventListener("click", () => answer(button, true, takeoverChoices("white")[index].choice));
  });
  decline.addEventListener("click", () => answer(decline, false));

  function showButtons(request) {
    const takeover = request.kind === "takeover";
    accept.hidden = takeover;
    takeoverChoices(request.colour).forEach(({ label }, index) => {
      choices[index].hidden = !takeover;
      choices[index].textContent = label;
    });
  }

  return {
    root,
    render(request) {
      if (!request || request.expiresAt === ranOut) return hide();
      if (!current || current.expiresAt !== request.expiresAt) {
        clearTimers();
        const deadline = requestDeadline(request, Date.now());
        current = { kind: request.kind, expiresAt: request.expiresAt, colour: request.colour, deadline };
        refreshTimer = setInterval(paint, BANNER_REFRESH_MS);
        endTimer = setTimeout(runOut, Math.max(0, deadline - Date.now()));
      }
      current.colour = request.colour;
      current.kind = request.kind;
      showButtons(request);
      root.hidden = false;
      paint();
    },
    destroy: clearTimers,
  };
}

/**
 * 2026-11-23: a watcher's "Ask to play" in an online room with two people, and the
 * line under it (waiting for an answer, declined, …). render(view.takeover).
 */
function buildTakeoverRow(call) {
  const root = make("div", { className: "takeover", "data-testid": "takeover" });
  const ask = make("button", { className: "btn btn-primary", type: "button", "data-testid": "takeover-ask" }, "Ask to play");
  const line = make("p", { className: "t-small t-muted takeover-line", "data-testid": "takeover-line", "aria-live": "polite" });
  root.append(ask, line);
  root.hidden = true;
  busyClick(ask, () => call("onAskTakeover"));
  return {
    root,
    render(takeover) {
      root.hidden = !takeover;
      ask.hidden = !takeover || !takeover.ask;
      line.textContent = (takeover && takeover.text) || "";
      line.hidden = !line.textContent;
    },
  };
}

/**
 * P2 U4: the computer's controls (Take back, Hint, Resign), the resign confirm and the
 * "didn't answer" line with Try again. render(view.computer) shows or hides each part.
 */
function buildComputerRow(call) {
  const root = make("div", { className: "computer-controls", "data-testid": "computer-controls" });
  const buttons = make("div", { className: "computer-buttons" });
  const takeback = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "computer-takeback" }, "Take back");
  const hint = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "computer-hint" }, "Hint");
  const resign = make("button", { className: "btn btn-quiet", type: "button", "data-testid": "computer-resign" }, "Resign");
  buttons.append(takeback, hint, resign);
  const confirm = make("div", {
    className: "computer-confirm", role: "alertdialog", "aria-labelledby": "computer-confirm-text", "data-testid": "resign-confirm",
  });
  const question = make("p", { className: "computer-confirm-text", id: "computer-confirm-text" }, RESIGN_QUESTION);
  const yes = make("button", { className: "btn btn-primary", type: "button", "data-testid": "resign-confirm-yes" }, "Resign");
  const no = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "resign-confirm-no" }, "Keep playing");
  const confirmButtons = make("div", { className: "computer-confirm-actions" });
  confirmButtons.append(yes, no);
  confirm.append(question, confirmButtons);
  confirm.hidden = true;
  const noAnswer = make("p", { className: "computer-no-answer", role: "alert", "data-testid": "computer-no-answer" });
  const retry = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "computer-retry" }, "Try again");
  noAnswer.append(make("span", {}, `${NO_ANSWER_TEXT} `), retry);
  noAnswer.hidden = true;
  root.append(buttons, confirm, noAnswer);
  root.hidden = true;

  function closeConfirm({ returnFocus = true } = {}) {
    if (confirm.hidden) return;
    confirm.hidden = true;
    if (returnFocus) resign.focus({ preventScroll: true });
  }

  busyClick(takeback, () => call("onTakeback"));
  busyClick(hint, () => call("onHint"));
  resign.addEventListener("click", () => {
    if (isBusy(resign)) return;
    confirm.hidden = false;
    no.focus({ preventScroll: true });
  });
  no.addEventListener("click", () => closeConfirm());
  yes.addEventListener("click", () => {
    closeConfirm({ returnFocus: false });
    runBusy(resign, () => call("onResign"));
  });
  confirm.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    closeConfirm();
  });
  busyClick(retry, () => call("onComputerRetry"));

  return {
    root,
    render(view) {
      root.hidden = !view;
      if (!view) {
        closeConfirm({ returnFocus: false });
        return;
      }
      const { controls } = view;
      for (const [button, control] of [[takeback, controls.takeback], [hint, controls.hint], [resign, controls.resign]]) {
        button.hidden = !control.show;
        button.disabled = !control.enabled;
      }
      buttons.hidden = !controls.resign.show;
      if (!controls.resign.enabled) closeConfirm({ returnFocus: false });
      noAnswer.hidden = !view.noAnswer;
    },
  };
}

/**
 * Saved positions (2026-11-26): "Save position" with its notice (FR1.1, FR1.3), the
 * "From saved: …" label (FR5.3, FR6.2), "Back to the saved position" with a confirm
 * (FR5.2, FR7.5) and the watch panel while the computer plays both sides (FR7.1-FR7.3).
 */
function buildSavedRow(call) {
  const root = make("div", { className: "saved-row", "data-testid": "saved-row" });
  const origin = make("p", { className: "saved-origin t-small", "data-testid": "origin-label" });
  const buttons = make("div", { className: "saved-buttons" });
  const save = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "save-position" }, "Save position");
  const reset = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "reset-position" }, "Back to the saved position");
  buttons.append(save, reset);
  const notice = make("p", { className: "saved-notice t-small", role: "status", "data-testid": "save-notice" });
  notice.hidden = true;
  const confirm = make("div", { className: "computer-confirm", role: "alertdialog", "aria-labelledby": "reset-confirm-text", "data-testid": "reset-confirm" });
  const question = make("p", { className: "computer-confirm-text", id: "reset-confirm-text" }, "Go back to the saved position? The moves since then are removed.");
  const yes = make("button", { className: "btn btn-primary", type: "button", "data-testid": "reset-confirm-yes" }, "Go back");
  const no = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "reset-confirm-no" }, "Keep playing");
  const confirmButtons = make("div", { className: "computer-confirm-actions" });
  confirmButtons.append(yes, no);
  confirm.append(question, confirmButtons);
  confirm.hidden = true;

  const watch = make("div", { className: "watch-panel", role: "group", "aria-label": "The computer plays both sides", "data-testid": "watch-panel" });
  const watchButtons = make("div", { className: "watch-buttons" });
  const pause = make("button", { className: "btn btn-secondary", type: "button", "aria-pressed": "false", "data-testid": "watch-pause" }, "Pause");
  const step = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "watch-step" }, "Step");
  watchButtons.append(pause, step);
  const takeButtons = make("div", { className: "watch-buttons" });
  const takeWhite = make("button", { className: "btn btn-primary", type: "button", "data-testid": "take-over-white" }, "Take over White");
  const takeBlack = make("button", { className: "btn btn-primary", type: "button", "data-testid": "take-over-black" }, "Take over Black");
  takeButtons.append(takeWhite, takeBlack);
  const line = make("p", { className: "watch-line t-small", "aria-live": "polite", "data-testid": "best-line" });
  watch.append(watchButtons, takeButtons, line);
  watch.hidden = true;
  root.append(origin, buttons, notice, confirm, watch);
  root.hidden = true;
  let paused = false;

  function closeConfirm({ returnFocus = true } = {}) {
    if (confirm.hidden) return;
    confirm.hidden = true;
    if (returnFocus) reset.focus({ preventScroll: true });
  }

  busyClick(save, async () => {
    notice.hidden = true;
    const answer = await call("onSavePosition");
    if (!answer) return;
    notice.replaceChildren();
    if (answer.ok) {
      const link = make("a", { href: "/learn/saved", "data-testid": "save-notice-link" }, "Training → Saved");
      link.addEventListener("click", (event) => {
        event.preventDefault();
        call("onOpenSaved");
      });
      notice.append(make("span", {}, "Position saved. Find it in "), link, make("span", {}, "."));
    } else notice.append(make("span", {}, answer.message || "The position could not be saved."));
    notice.dataset.tone = answer.ok ? "ok" : "error";
    notice.hidden = false;
  });
  reset.addEventListener("click", () => {
    if (isBusy(reset)) return;
    confirm.hidden = false;
    no.focus({ preventScroll: true });
  });
  no.addEventListener("click", () => closeConfirm());
  yes.addEventListener("click", () => {
    closeConfirm({ returnFocus: false });
    runBusy(reset, () => call("onResetPosition"));
  });
  confirm.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    closeConfirm();
  });
  pause.addEventListener("click", () => call("onWatchPause", !paused));
  busyClick(step, () => call("onWatchStep"));
  busyClick(takeWhite, () => call("onTakeOver", "white"));
  busyClick(takeBlack, () => call("onTakeOver", "black"));

  return {
    root,
    render(view) {
      const saved = view.saved || { canSave: false, origin: null, canReset: false, watch: null };
      origin.textContent = saved.origin || "";
      origin.hidden = !saved.origin;
      save.hidden = !saved.canSave;
      reset.hidden = !saved.canReset;
      if (!saved.canReset) closeConfirm({ returnFocus: false });
      buttons.hidden = save.hidden && reset.hidden;
      watch.hidden = !saved.watch;
      if (saved.watch) {
        paused = saved.watch.paused;
        pause.textContent = paused ? "Resume" : "Pause";
        pause.setAttribute("aria-pressed", String(paused));
        step.disabled = !paused;
        line.textContent = saved.watch.line && saved.watch.line.length
          ? `Computer's best line: ${saved.watch.line.join(" ")}` : "Computer's best line: working it out…";
      }
      root.hidden = origin.hidden && buttons.hidden && watch.hidden && notice.hidden;
    },
    clearNotice() {
      notice.hidden = true;
    },
  };
}

function buildContinueRow(onContinueLink, onCopy) {
  const row = make("div", { className: "continue-row", "data-testid": "continue-row" });
  const heading = make("p", { className: "continue-title" }, "Continue on another device");
  const get = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "continue-link" }, "Get a private continue link");
  const result = make("div", { className: "continue-result" });
  result.hidden = true;
  const warning = make("p", { className: "continue-warning", "data-testid": "continue-warning" }, CONTINUE_WARNING);
  const label = make("label", { for: "continue-field" }, "Private link");
  const field = make("input", { id: "continue-field", className: "link-field", type: "text", readonly: "", "data-testid": "continue-field" });
  const copy = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "continue-copy" }, "Copy");
  const expiry = make("p", { className: "t-small t-muted" }, "It works once, for 10 minutes.");
  const fieldRow = make("div", { className: "link-row" });
  fieldRow.append(field, copy);
  result.append(warning, label, fieldRow, expiry);
  const error = make("p", { className: "field-error", role: "alert", "data-testid": "continue-error" });
  row.append(heading, get, result, error);

  get.addEventListener("click", () => runBusy(get, async () => {
    error.textContent = "";
    get.disabled = true;
    try {
      const answer = await onContinueLink();
      if (answer && answer.ok && answer.url) {
        field.value = answer.url;
        result.hidden = false;
        field.focus();
        field.select();
      } else {
        error.textContent = (answer && answer.message) || CONTINUE_FAILED;
      }
    } catch (failure) {
      console.error("JustChess: the continue link request failed", failure);
      error.textContent = CONTINUE_FAILED;
    } finally {
      get.disabled = false;
    }
  }));
  copy.addEventListener("click", async () => {
    const outcome = await onCopy(field.value);
    if (outcome === "copied") {
      copy.textContent = "Copied";
      setTimeout(() => { copy.textContent = "Copy"; }, 1600);
    } else {
      field.focus();
      field.select();
    }
  });
  return row;
}

export function createGameScreen(container, deps = {}) {
  if (!(container instanceof Element)) throw new TypeError("createGameScreen needs a container element");
  const { settings } = deps;
  if (!settings || typeof settings.get !== "function") throw new TypeError("createGameScreen needs the settings store");
  const call = (name, ...args) => (typeof deps[name] === "function" ? deps[name](...args) : undefined);

  const root = make("section", { className: "game", "aria-label": "Game", "data-testid": "game" });

  // --- board column -------------------------------------------------------
  const boardCol = make("div", { className: "game-board-col" });
  const boardRoot = make("div", { className: "game-board", "data-testid": "game-board" });
  // The players line, then a small "Switch colour" link while seat A may take the other colour.
  const playersRow = make("p", { className: "players" });
  const players = make("span", { "data-testid": "players" });
  const switchSide = make("button", { className: "btn btn-quiet players-switch", type: "button", "data-testid": "switch-side" }, "Switch colour");
  switchSide.hidden = true;
  // 2026-12-26: focus mode shows only the board (app.css "focus mode"); offered while a game is played.
  const focusOpen = make("button", { className: "btn btn-secondary players-focus", type: "button", title: "Show only the board", "data-testid": "focus-open" }, "Focus");
  focusOpen.hidden = true;
  const focusClose = make("button", { className: "btn btn-secondary focus-close", type: "button", title: "Leave focus mode", "aria-label": "Leave focus mode", "data-testid": "focus-close" }, "✕");
  focusClose.hidden = true;
  playersRow.append(players, switchSide, focusOpen);
  let switchTo = null;
  busyClick(switchSide, () => (switchTo ? call("onSwitchSide", switchTo) : undefined));
  boardCol.append(boardRoot, focusClose);

  // --- side column --------------------------------------------------------
  const side = make("div", { className: "game-side" });
  const status = make("div", { className: "status", role: "status", "aria-live": "polite", "data-testid": "status" });
  const dot = make("span", { className: "status-dot", "aria-hidden": "true" });
  const statusBody = make("p", { className: "status-body" });
  const statusText = make("strong", { className: "status-text", "data-testid": "status-text" });
  const statusSub = make("span", { className: "status-sub", "data-testid": "status-sub" });
  statusBody.append(statusText, statusSub);
  status.append(dot, statusBody);
  const flashLine = make("p", { className: "status-flash", role: "alert", "data-testid": "status-flash" });
  // U5: the notifications module fills this slot (notify.attachBanner); hidden until an alert.
  const notifyBanner = make("p", { className: "notify-banner", role: "status", "data-testid": "notify-banner" });
  notifyBanner.hidden = true;

  const claims = make("div", { className: "claims" });
  const claimDraw = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "claim-draw" });
  const claimWin = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "claim-win" });
  // Issue #2: beside "Claim win (opponent left)", offered under exactly the same condition.
  const computerInstead = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "computer-instead" });
  claims.append(claimDraw, claimWin, computerInstead);

  const notices = make("ul", { className: "notices", "data-testid": "notices" });

  const actions = make("div", { className: "game-actions" });
  const settingsToggle = make("button", {
    className: "btn btn-quiet", type: "button", "aria-expanded": "false", "aria-controls": "settings-sheet", "data-testid": "settings-toggle",
  }, "Game settings");
  actions.append(settingsToggle);

  const sheetPanel = make("div", { className: "settings-sheet", id: "settings-sheet", "data-testid": "settings-sheet" });
  sheetPanel.hidden = true;
  const sheetHead = make("div", { className: "settings-sheet-head" });
  const sheetTitle = make("h2", { className: "settings-sheet-title" }, "Game settings");
  const sheetClose = make("button", { className: "btn btn-quiet", type: "button", "data-testid": "settings-close" }, "Close");
  sheetHead.append(sheetTitle, sheetClose);
  const continueRow = buildContinueRow(() => call("onContinueLink"), (text) => call("onCopy", text));
  sheetPanel.append(sheetHead);
  const panel = renderSettingsPanel(sheetPanel, settings, {
    extraRows: continueRow,
    ...(typeof deps.notificationsHook === "function" ? { onNotificationsToggle: deps.notificationsHook } : {}),
  });

  const sheet = make("section", { className: "sheet", "aria-labelledby": "sheet-title", "data-testid": "scoresheet" });
  const sheetHeading = make("h2", { className: "sheet-title", id: "sheet-title" }, "Scoresheet");
  const table = make("table");
  const caption = make("caption", { className: "visually-hidden" }, "Moves of this game");
  const thead = make("thead");
  const headRow = make("tr");
  headRow.append(make("th", { scope: "col" }, "No."), make("th", { scope: "col" }, "White"), make("th", { scope: "col" }, "Black"));
  thead.append(headRow);
  const tbody = make("tbody", { "data-testid": "scoresheet-rows" });
  table.append(caption, thead, tbody);
  const sheetToggle = make("button", { className: "btn btn-quiet sheet-toggle", type: "button", "aria-expanded": "false", "data-testid": "scoresheet-toggle" });
  sheetToggle.hidden = true;
  const resultRow = make("div", { className: "sheet-result" });
  const resultCell = make("b", { "data-testid": "result" });
  resultRow.append(make("span", {}, "Result"), resultCell);
  sheet.append(sheetHeading, table, sheetToggle, resultRow);

  const score = make("p", { className: "score", "data-testid": "score" });

  const drawer = make("details", { className: "lessons", "data-testid": "lessons" });
  const summary = make("summary", {}, "Learn openings");
  summary.append(make("span", {}, " — your game keeps running"));
  const lessonsMount = make("div", { className: "lessons-mount", "data-testid": "lessons-mount" });
  drawer.append(summary, lessonsMount);

  const captured = buildCapturedRow();
  const levelDialog = buildLevelDialog(() => (typeof deps.getComputerLevel === "function" ? deps.getComputerLevel() : "casual"));
  const passAlong = buildPassAlongRow(call, levelDialog); // P2 U3
  const requestBanner = buildRequestBanner(call); // P2 U3: above the status (Screen 6)
  const computerRow = buildComputerRow(call); // P2 U4
  const takeoverRow = buildTakeoverRow(call); // 2026-11-23: a watcher asks to play
  const savedRow = buildSavedRow(call); // 2026-11-26: saved positions
  const backToGames = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "joiner-back" }, "Back to your games");
  backToGames.hidden = true;
  backToGames.addEventListener("click", () => call("onBackToGames"));
  side.append(requestBanner.root, status, captured.root, flashLine, notifyBanner, claims, computerRow.root, savedRow.root, passAlong.row, takeoverRow.root, backToGames,
    notices, actions,
    sheetPanel, sheet, score, drawer);
  const banner = make("button", { className: "btn btn-primary lessons-banner", type: "button", "data-testid": "lessons-banner" }, BANNER_TEXT);
  banner.hidden = true;
  root.append(boardCol, side, banner, levelDialog.element);
  container.append(root);

  const overlay = createOverlay(boardCol, {
    onPlayAgain: () => call("onPlayAgain"),
    onShareResult: () => call("onShareResult"),
    onShareLink: () => call("onShareLink"),
  });
  boardCol.append(playersRow);

  // 2026-12-26: the blunder tip stands under the board. Where the panel is beside the board and
  // the tip would not fit under it (landscape, low windows), it opens the panel instead. In focus
  // mode it lies in the free strip (app.css), turned for the far player across one device.
  const tip = deps.blunderTip || null;
  if (tip) {
    boardRoot.after(tip.element);
    // A tap on the board is "Choose another move"; caught first, so it does nothing else.
    boardRoot.addEventListener("click", (event) => {
      if (!tip.isOpen) return;
      event.stopPropagation();
      tip.cancel();
    }, true);
  }

  function placeTip(far) {
    const { element } = tip;
    const hadFocus = element.contains(document.activeElement) ? document.activeElement : null;
    element.classList.toggle("is-far", far);
    boardRoot.after(element);
    const beside = side.getBoundingClientRect().left >= boardRoot.getBoundingClientRect().right;
    if (!focusMode && beside && element.getBoundingClientRect().bottom > window.innerHeight) side.prepend(element);
    hadFocus?.focus({ preventScroll: true });
    if (!focusMode) element.scrollIntoView({ block: "nearest" });
  }

  // P2 U1, BR1.6: what the captured row was last drawn from, and the player's move awaiting the server.
  const capturedInput = { rows: [], pending: null, seat: false, colour: "white" };
  let lastPlies = null;
  let lastStatus = null;
  const repaintPending = () => {
    if (capturedInput.pending) captured.paint(capturedInput, "settle");
  };

  const innerBoard = createBoard(boardRoot, {
    interactive: false,
    labels: settings.get("labels"),
    onMove: (uci) => {
      capturedInput.pending = uci;
      renderStatus(SAVING_STATUS, { keep: false }); // until the server answers
      call("onMove", uci);
    },
    onCaptureShown: repaintPending,
  });
  // The board as callers see it: a refused move also drops the pending capture from the row (no fade).
  const board = {
    set: (partial) => innerBoard.set(partial),
    reject() {
      const hadPending = capturedInput.pending !== null;
      capturedInput.pending = null;
      innerBoard.reject();
      if (hadPending && lastStatus) renderStatus(lastStatus);
      if (hadPending && lastPlies !== null) captured.paint(capturedInput, "none");
    },
    focus: () => innerBoard.focus(),
    destroy: () => innerBoard.destroy(),
    get liveRegion() {
      return innerBoard.liveRegion;
    },
    get mode() {
      return innerBoard.mode;
    },
  };
  const hintArrow = createHintArrow(boardRoot); // P2 U4
  const applied = { fen: null, orientation: "white", faceToFace: false, legalMoves: [], interactive: false, labels: settings.get("labels") };
  const unsubscribe = settings.subscribe((key, value) => {
    if (key === "labels" && value !== applied.labels) {
      applied.labels = value;
      board.set({ labels: value });
    }
  });

  let flashTimer = null;
  let sheetExpanded = false;
  let lessonsStarted = false;
  let lessonsHandle = null;

  // --- behaviour ------------------------------------------------------------

  let focusMode = false;

  function setFocusMode(on, { moveFocus = true } = {}) {
    if (on === focusMode) return;
    focusMode = on;
    document.documentElement.classList.toggle("is-focus-mode", on); // hides the top bar and the footer too
    focusClose.hidden = !on;
    if (on && tip && tip.isOpen) boardRoot.after(tip.element); // the panel is hidden now
    if (!moveFocus) return;
    if (on) board.focus();
    else focusOpen.focus({ preventScroll: true });
  }

  /** The danger of the move the tip asks about ({ from, to, king } or null), drawn while the tip is open. */
  function showDanger(danger, { far = false } = {}) {
    if (!root.isConnected) return; // the room was left while the tip was open
    if (tip && tip.isOpen) placeTip(far);
    board.set({ danger });
    if (capturedInput.pending) renderStatus(danger || (tip && tip.isOpen) ? CHOOSING_STATUS : SAVING_STATUS, { keep: false });
  }

  // On the document: Escape also works before anything on the board has focus. A
  // selected piece, the promotion picker, the blunder tip and the dialogs take their own Escape first.
  function onFocusEscape(event) {
    if (event.key !== "Escape" || !focusMode || event.defaultPrevented) return;
    event.preventDefault();
    setFocusMode(false);
  }

  focusOpen.addEventListener("click", () => setFocusMode(true));
  focusClose.addEventListener("click", () => setFocusMode(false));
  document.addEventListener("keydown", onFocusEscape);

  function setSettingsOpen(open, { returnFocus = true } = {}) {
    sheetPanel.hidden = !open;
    settingsToggle.setAttribute("aria-expanded", String(open));
    if (open) sheetPanel.querySelector("input, button")?.focus({ preventScroll: true });
    else if (returnFocus) settingsToggle.focus({ preventScroll: true });
  }

  function onKeydown(event) {
    if (event.key === "Escape" && !sheetPanel.hidden) {
      event.preventDefault();
      setSettingsOpen(false);
    }
  }

  settingsToggle.addEventListener("click", () => setSettingsOpen(sheetPanel.hidden));
  sheetClose.addEventListener("click", () => setSettingsOpen(false));
  root.addEventListener("keydown", onKeydown);
  busyClick(claimDraw, () => call("onClaimDraw"));
  busyClick(claimWin, () => call("onClaimWin"));
  busyClick(computerInstead, async () => {
    const level = await levelDialog.open(computerInstead, REPLACE_DIALOG_COPY);
    if (level) await call("onReplaceLeftOpponent", level); // Cancel changes nothing (FR1.3)
  });
  sheetToggle.addEventListener("click", () => {
    sheetExpanded = !sheetExpanded;
    applySheetCollapse();
  });
  function startLessons() {
    lessonsStarted = true;
    try {
      const handle = call("lessonsMount", lessonsMount);
      lessonsHandle = handle && typeof handle.destroy === "function" ? handle : null;
    } catch (error) {
      console.error("JustChess: the lessons drawer could not be filled", error);
    }
  }

  function stopLessons() {
    if (!lessonsHandle) return;
    const handle = lessonsHandle;
    lessonsHandle = null;
    try {
      handle.destroy();
    } catch (error) {
      console.error("JustChess: the lessons drawer could not be cleared", error);
    }
  }

  drawer.addEventListener("toggle", () => {
    if (drawer.open && !lessonsStarted) startLessons();
    if (!drawer.open) banner.hidden = true;
  });
  banner.addEventListener("click", () => {
    drawer.open = false;
    banner.hidden = true;
    boardRoot.scrollIntoView({ block: "start", behavior: "smooth" });
    board.focus();
  });

  function applySheetCollapse() {
    const rows = tbody.rows.length;
    const collapsible = rows > PHONE_ROWS;
    sheetToggle.hidden = !collapsible;
    sheet.classList.toggle("is-collapsed", collapsible && !sheetExpanded);
    sheetToggle.setAttribute("aria-expanded", String(sheetExpanded));
    sheetToggle.textContent = sheetExpanded ? `Show the last ${PHONE_ROWS} moves` : `Show all ${rows} moves`;
  }

  function renderBoard(view, reconnecting) {
    const next = view.board;
    const partial = {};
    if (next.orientation !== applied.orientation) partial.orientation = next.orientation;
    if (next.faceToFace !== applied.faceToFace) partial.faceToFace = next.faceToFace;
    if (next.lastMoveBy !== applied.lastMoveBy) partial.lastMoveBy = next.lastMoveBy; // before fen: the pulse reads it
    if (next.fen !== applied.fen) {
      partial.fen = next.fen;
      partial.lastMove = next.lastMove;
      partial.check = next.check;
    }
    if (!sameList(next.legalMoves, applied.legalMoves)) partial.legalMoves = next.legalMoves;
    if (next.interactive !== applied.interactive) partial.interactive = next.interactive;
    if (Object.keys(partial).length) {
      board.set(partial);
      Object.assign(applied, partial);
    }
    boardRoot.classList.toggle("is-reconnecting", reconnecting);
  }

  function renderStatus(statusView, { keep = true } = {}) {
    if (keep) lastStatus = statusView;
    status.setAttribute("aria-busy", String(statusView === SAVING_STATUS));
    statusText.textContent = statusView.text;
    statusSub.textContent = statusView.sub || "";
    statusSub.hidden = !statusView.sub;
    status.dataset.tone = statusView.tone;
    status.dataset.dot = statusView.dot || "none";
  }

  function renderClaims(view) {
    claimDraw.hidden = !view.claims.draw;
    claimDraw.textContent = view.claims.drawLabel || "";
    claimWin.hidden = !view.claims.win;
    claimWin.textContent = view.claims.winLabel;
    computerInstead.hidden = !view.claims.computerInstead;
    computerInstead.textContent = view.claims.computerInsteadLabel || "";
    claims.hidden = claimDraw.hidden && claimWin.hidden && computerInstead.hidden;
  }

  function renderNotices(list) {
    notices.replaceChildren(...list.map((notice) => {
      const item = make("li", { className: "notice", "data-notice": notice.key });
      item.append(make("span", {}, notice.text));
      if (notice.action === "startNew") {
        const button = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "start-new-game" }, "Start a new game");
        busyClick(button, () => call("onStartNew"));
        item.append(button);
      }
      if (notice.action === "notifications") {
        const button = make("button", { className: "btn btn-primary", type: "button", "data-testid": "notifications-turn-on" }, "Turn on");
        busyClick(button, () => call("onTurnOnNotifications", notice.key));
        item.append(button);
      }
      if (notice.action === "notifications" || notice.action === "dismiss") {
        const button = make("button", { className: "btn btn-secondary", type: "button", "data-testid": "notice-dismiss" }, notice.action === "dismiss" ? "OK" : "Not now");
        button.addEventListener("click", () => call("onDismissNotice", notice.key));
        item.append(button);
      }
      return item;
    }));
    notices.hidden = list.length === 0;
  }

  function renderSheet(sheetView, endPhase) {
    const rows = sheetView.rows.map((row, index) => {
      const tr = make("tr");
      if (index < sheetView.rows.length - PHONE_ROWS) tr.className = "is-older";
      const cells = [make("td", {}, String(row.number)), make("td", { className: "move" }, row.white), make("td", { className: "move" }, row.black)];
      if (sheetView.latest && sheetView.latest.row === index) {
        cells[sheetView.latest.side === "white" ? 1 : 2].classList.add("is-latest");
      }
      tr.append(...cells);
      return tr;
    });
    tbody.replaceChildren(...rows);
    applySheetCollapse();
    if (endPhase !== "sequence") resultCell.textContent = endPhase === "shown" ? sheetView.result || "" : "";
  }

  let capturedKey = null;

  /**
   * BR1.6: the row follows the server move list. A new position drops the pending
   * move. Only one new half-move fades in (after the board's capture copy); the
   * first render, a reconnect and a jump of several moves draw it at once.
   */
  function renderCaptured(view, reconnecting, fenChanged) {
    if (fenChanged) capturedInput.pending = null;
    const rows = view.scoresheet.rows;
    const plies = plyCount(rows);
    Object.assign(capturedInput, { rows, seat: Boolean(view.seat), colour: view.board.orientation });
    const key = JSON.stringify([rows, capturedInput.pending, capturedInput.seat, capturedInput.colour]);
    if (key === capturedKey) return; // a presence-only snapshot: leave a running fade alone
    const fade = lastPlies !== null && plies === lastPlies + 1 && !reconnecting ? "after-capture" : "none";
    capturedKey = key;
    lastPlies = plies;
    captured.paint(capturedInput, fade);
  }

  function render(view, { endPhase = null } = {}) {
    const reconnecting = Boolean(view.dimmed);
    const fenChanged = view.board.fen !== applied.fen;
    renderBoard(view, reconnecting);
    const savingMove = capturedInput.pending !== null && !fenChanged && board.mode === "pending";
    renderCaptured(view, reconnecting, fenChanged);
    players.textContent = `${playsLine(view.players.white, "White")} · ${playsLine(view.players.black, "Black")}`;
    switchTo = view.passAlong && view.passAlong.switchTo ? view.passAlong.switchTo : null;
    switchSide.hidden = !switchTo;
    switchSide.setAttribute("aria-label", switchTo ? `Switch colour: play ${switchTo === "white" ? "White" : "Black"}` : "Switch colour");
    focusOpen.hidden = !view.playing;
    if (!view.playing && !view.overlay) setFocusMode(false, { moveFocus: false }); // back to waiting: the controls matter again
    if (savingMove) lastStatus = view.status; // the move is still on its way: keep "Saving your move…"
    else renderStatus(view.status);
    renderClaims(view);
    passAlong.render(view.passAlong || { playHere: false, playComputer: false, switchTo: null, waitForFriend: false, practiceNote: false });
    requestBanner.render(view.joinRequest || null);
    takeoverRow.render(view.takeover || null);
    computerRow.render(view.computer || null);
    savedRow.render(view);
    hintArrow.show(view.computer ? view.computer.hint : null, view.board.orientation);
    backToGames.hidden = true;
    renderNotices(view.notices);
    continueRow.hidden = !view.seat;
    renderSheet(view.scoresheet, endPhase);
    score.textContent = view.score.line || `Room score: ${view.score.text}`;
    overlay.render(view.overlay, { visible: endPhase === "shown" });
    root.dataset.state = view.overlay ? "over" : view.status.tone === "baize" ? "your-move" : "game";
  }

  function renderJoining(code) {
    renderStatus({ text: STATUS_TEXT.joining, sub: code ? `Room ${code}` : null, tone: "surface", dot: null });
    players.textContent = "";
    focusOpen.hidden = true;
    setFocusMode(false, { moveFocus: false });
    switchSide.hidden = true;
    switchTo = null;
    captured.reset();
    capturedInput.pending = null;
    capturedKey = null;
    lastPlies = null;
    renderClaims({ claims: { draw: null, win: false, winLabel: "" } });
    passAlong.render({ playHere: false, playComputer: false, switchTo: null, waitForFriend: false, practiceNote: false });
    requestBanner.render(null);
    takeoverRow.render(null);
    computerRow.render(null);
    hintArrow.clear();
    backToGames.hidden = true;
    renderNotices([]);
    continueRow.hidden = true;
    tbody.replaceChildren();
    applySheetCollapse();
    resultCell.textContent = "";
    score.textContent = "";
    overlay.render(null);
  }

  /** P2 U3 W4: the joiner's page: the waiting text, or a final answer with "Back to your games". */
  function renderJoiner(text, { waiting = false } = {}) {
    renderJoining(null);
    renderStatus({ text, sub: null, tone: "surface", dot: waiting ? "hollow" : null });
    backToGames.hidden = waiting;
  }

  return {
    render,
    renderJoining,
    renderJoiner,
    flash(message) {
      if (flashTimer !== null) clearTimeout(flashTimer);
      flashLine.textContent = message || "";
      flashTimer = message ? setTimeout(() => {
        flashLine.textContent = "";
        flashTimer = null;
      }, FLASH_MS) : null;
    },
    showBanner(show) {
      banner.hidden = !(show && drawer.open);
    },
    get drawerOpen() {
      return drawer.open;
    },
    showDanger,
    board,
    boardRoot,
    resultCell,
    overlay,
    lessonsMount,
    notifyBanner,
    focusBoard() {
      board.focus();
    },
    destroy() {
      if (flashTimer !== null) clearTimeout(flashTimer);
      requestBanner.destroy();
      hintArrow.destroy();
      stopLessons();
      unsubscribe();
      root.removeEventListener("keydown", onKeydown);
      tip?.element.remove();
      document.removeEventListener("keydown", onFocusEscape);
      setFocusMode(false, { moveFocus: false });
      panel.destroy();
      overlay.destroy();
      board.destroy();
      root.remove();
    },
  };
}
