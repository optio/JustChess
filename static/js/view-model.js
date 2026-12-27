/**
 * JustChess game screen view model (U3). PURE: no DOM, no network, no clock.
 *
 *   viewModel(snapshot, ctx) -> View
 *
 * Turns one server snapshot (U1, BR2.5) plus the screen context into
 * everything the game screen draws. The screen never reads the snapshot
 * directly (BR3.1), so every rule below is testable in Node.
 *
 * ctx: {
 *   connection: "open" | "reconnecting" | "paused",
 *   watching:   boolean   this device holds no seat (room full, seat moved, seat lost)
 *   notices:    [{ key, colour? }]  from the screen state (screen-state.js)
 *   takeover:   null | { phase }   the watcher's own takeover request (2026-11-23)
 * }
 *
 * View: {
 *   board:      { fen, orientation, legalMoves, lastMove (UCI or null), lastMoveBy ("self" | "opponent" | null), check, interactive,
 *                 faceToFace (pass-along: the far player's pieces are upside down) }
 *   playing:    a game is under way (the game screen then offers focus mode)
 *   status:     { text, sub, tone: "baize" | "surface", dot: "solid" | "hollow" | "red" | "hourglass" | null }   BR3.4
 *   claims:     { draw: null | "threefold" | "fifty_moves" | "unknown", drawLabel, win }  BR3.7
 *   scoresheet: { rows: [{ number, white, black }], latest: { row, side } | null, result }  BR3.5
 *   score:      { left: { label, wins }, right: { label, wins }, draws, text }        BR3.6
 *   players:    { white, black }  ("You", "Opponent", "Player A", "Player B")
 *   overlay:    null | { title, subtitle, rematch, shareText }                         BR4.2, BR4.3
 *   notices:    [{ key, text, action }]
 *   yourMove:   boolean
 *   passAlong:  { playHere, waitForFriend, practiceNote }   P2 U3 (pass-along.js controlsFor)
 *   joinRequest: null | { kind: "join" | "takeover", colour, expiresAt, expiresIn }   P2 U3 seat A; takeover: either seat
 *   takeover:   null | { ask, text }   2026-11-23: a watcher of an online room may ask to play (ctx.takeover: { phase })
 * }
 *
 * Also exported for tests and for app.js: endTitle, resultText, colourName,
 * lastSan, announcement, noticeText and the claim labels.
 *
 * P2 U3: for seat A in a pass-along room (snapshot.mode "pass_along") it is
 * always your move while the game plays: the board is interactive with the
 * server's legal moves for either colour, and the status reads
 * "Pass-along: <colour> to move" in baize. A finished uncounted game reads
 * "Practice game over".
 *
 * P2 U4 (BR8.2): for a computer room (snapshot.mode "computer") the opponent is
 * "Computer · <level>", the status says "Computer is thinking…", "Waiting for
 * the computer… (n ahead)" or why the computer can't move (then the board is
 * not interactive), there are no claim buttons, the score reads "This level:
 * You n · Computer n · Draws n" (score.line), and the overlay offers no Share
 * result (overlay.share false). View.computer is null for friend rooms, else
 * { label, controls: { takeback, hint, resign }, hint, noAnswer } from the
 * extra ctx fields hintPending, hint ({ from, to, version }) and noAnswer; the
 * hint is shown only for the snapshot version it was computed for, on the
 * player's turn.
 */

import { controlsFor as computerControls, opponentLabel, scoreLine, statusText as computerStatusText } from "./computer.js";
import { OFFLINE_SUB, PASS_ALONG_SUB, PRACTICE_OVER, TAKEOVER_TEXT, controlsFor } from "./pass-along.js";

/**
 * P2 U3: seat A's join-request banner facts: the joiner's colour and the expiry, or null.
 * 2026-11-23: in an online room a request is a watcher asking to play, for either seat:
 * kind "takeover" and colour = the answering player's own colour.
 */
function joinRequestOf(snapshot, seat) {
  const request = snapshot.joinRequest;
  if (!seat || !request || !Number.isFinite(request.expiresIn)) return null;
  if (snapshot.mode === "online") {
    const colour = snapshot.colour === "black" ? "black" : "white";
    return { kind: "takeover", colour, expiresAt: request.expiresAt, expiresIn: request.expiresIn };
  }
  if (snapshot.slot !== "A") return null;
  const colour = snapshot.seats && snapshot.seats.B && snapshot.seats.B.colour === "white" ? "white" : "black";
  return { kind: "join", colour, expiresAt: request.expiresAt, expiresIn: request.expiresIn };
}

/**
 * 2026-11-23: the watcher's "Ask to play" row in an online room with two people, or null.
 * ctx.takeover is null or { phase } (pass-along.js joiner phases plus the refusals).
 */
function takeoverOf(snapshot, seat, ctx) {
  if (seat || snapshot.mode !== "online") return null;
  const phase = ctx.takeover && typeof ctx.takeover.phase === "string" ? ctx.takeover.phase : null;
  const asking = phase === "waiting" || phase === "accepted";
  return { ask: !asking, text: phase ? TAKEOVER_TEXT[phase] || TAKEOVER_TEXT.unknown : null };
}

export const END_TITLES = Object.freeze({
  checkmate: "Checkmate",
  stalemate: "Stalemate",
  insufficient_material: "Draw — not enough pieces to mate",
  fivefold_repetition: "Draw by fivefold repetition",
  seventyfive_moves: "Draw by the 75-move rule",
  threefold_claimed: "Draw claimed (threefold repetition)",
  fifty_moves_claimed: "Draw claimed (50-move rule)",
  abandoned: "Opponent left",
  threefold_repetition: "Draw by threefold repetition",
  fifty_moves: "Draw by the 50-move rule",
  resigned: "Resigned",
});

export const FALLBACK_TITLE = "Game over";

export const CLAIM_DRAW_LABELS = Object.freeze({
  threefold: "Claim draw (threefold repetition)",
  fifty_moves: "Claim draw (50-move rule)",
  unknown: "Claim draw",
});

export const CLAIM_WIN_LABEL = "Claim win (opponent left)";
export const COMPUTER_INSTEAD_LABEL = "Play the computer instead"; // issue #2
export const REPLACED_ANNOUNCEMENT = "The computer now plays your opponent's side.";

export const STATUS_TEXT = Object.freeze({
  reconnecting: "Reconnecting…",
  paused: "Paused",
  waiting: "Waiting for your opponent. Send them the link.",
  waitingWatcher: "Waiting for the second player.",
  watching: "You're watching",
  yourMove: "Your move",
  check: "Check — your move",
  joining: "Joining the game…",
});

export const NOTICES = Object.freeze({
  storageBlocked: "This browser won't remember your seat. Keep this tab open, or use Continue on another device.",
  seatMoved: "This game was opened on another device, or your seat was given to someone else. You're watching now.",
  handedOver: "You gave your seat away. You're watching now.",
  seatsTaken: "This game already has two players.",
  seatLost: "This device is no longer seated in this game.",
  continueExpired: "This continue link has expired or was already used.",
  welcomeBack: "The computer played for you while you were away. You're back in the game.", // issue #2, FR6.2
  notificationsOff: "While you were away, this page couldn't tell you about new moves. Turn on notifications to hear when it's your turn.",
  notificationsBlocked: "While you were away, this page couldn't tell you about new moves. Notifications are blocked: allow them for this site in your browser's settings.",
  playedElsewhere: "This game was played on somewhere else. The board shows that game; the moves made here without internet were dropped.",
});

const RESULT_GLYPHS = Object.freeze({ "1-0": "1–0", "0-1": "0–1", "1/2-1/2": "½–½" });

/** BR4.2: the overlay title for an end reason; anything unknown is "Game over". */
export function endTitle(endReason) {
  return Object.hasOwn(END_TITLES, endReason) ? END_TITLES[endReason] : FALLBACK_TITLE;
}

/** BR3.5: "1-0" -> "1–0", "0-1" -> "0–1", "1/2-1/2" -> "½–½"; anything else -> null. */
export function resultText(result) {
  return Object.hasOwn(RESULT_GLYPHS, result) ? RESULT_GLYPHS[result] : null;
}

/** "white" -> "White". */
export function colourName(colour) {
  if (colour !== "white" && colour !== "black") throw new TypeError(`not a colour: ${JSON.stringify(colour)}`);
  return colour === "white" ? "White" : "Black";
}

function otherColour(colour) {
  return colour === "white" ? "black" : "white";
}

function otherSlot(slot) {
  return slot === "A" ? "B" : "A";
}

/** The SAN of the newest half-move in a moveList, or null. */
export function lastSan(moveList) {
  if (!Array.isArray(moveList) || moveList.length === 0) return null;
  const row = moveList[moveList.length - 1];
  return row.black || row.white || null;
}

function plyCount(moveList) {
  if (!Array.isArray(moveList)) return 0;
  return moveList.reduce((n, row) => n + (row.white ? 1 : 0) + (row.black ? 1 : 0), 0);
}

/** The colour that wins a result, or null for a draw / no result. */
export function winnerOf(result) {
  if (result === "1-0") return "white";
  if (result === "0-1") return "black";
  return null;
}

function validateSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") throw new TypeError("viewModel needs a snapshot object");
  for (const key of ["fen", "turn", "status", "game", "version"]) {
    if (snapshot[key] === undefined) throw new TypeError(`snapshot is missing ${key}`);
  }
}

function isSeat(snapshot, ctx) {
  return !ctx.watching && (snapshot.slot === "A" || snapshot.slot === "B");
}

/** P2 U3 BR1.2: seat A in a pass-along room moves both colours. */
function passAlongSeat(snapshot, seat) {
  return seat && snapshot.slot === "A" && snapshot.mode === "pass_along";
}

/** P2 U3: the pass-along statuses (baize while playing: it is always your move). */
function passAlongStatus(snapshot, ctx) {
  if (snapshot.status === "finished" && snapshot.counted === false) {
    const winner = winnerOf(snapshot.result);
    return { text: PRACTICE_OVER, sub: `${endTitle(snapshot.endReason)}. ${winner ? `${colourName(winner)} wins` : "Draw"}.`, tone: "surface", dot: null };
  }
  if (snapshot.status !== "playing") return null;
  const text = `Pass-along: ${colourName(snapshot.turn)} to move`;
  const sub = [snapshot.check ? `${colourName(snapshot.turn)} is in check` : null, ctx.offline ? OFFLINE_SUB : null].filter(Boolean).join(". ");
  return { text, sub: sub || PASS_ALONG_SUB, tone: "baize", dot: snapshot.check ? "red" : "solid" };
}

function presenceOf(snapshot, slot) {
  return snapshot.seats && snapshot.seats[slot] ? snapshot.seats[slot].presence : "empty";
}

function slotOfColour(snapshot, colour) {
  if (!snapshot.seats) return null;
  for (const slot of ["A", "B"]) {
    if (snapshot.seats[slot] && snapshot.seats[slot].colour === colour) return slot;
  }
  return null;
}

/**
 * A deliberately vague "last seen" for a seat's age in seconds: "a few minutes
 * ago", "more than 15 minutes ago", "more than 30 minutes ago", "about an hour
 * ago", "hours ago", "a day ago", "days ago"; null when unknown.
 */
export function lastSeenPhrase(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return null;
  const minutes = seconds / 60;
  if (minutes < 15) return "a few minutes ago";
  if (minutes < 30) return "more than 15 minutes ago";
  if (minutes < 60) return "more than 30 minutes ago";
  if (minutes < 120) return "about an hour ago";
  if (minutes < 24 * 60) return "hours ago";
  if (minutes < 48 * 60) return "a day ago";
  return "days ago";
}

/**
 * "Waiting for Black to move", or with the opponent's nickname when known:
 * "Waiting for Bob (Black) to move".
 */
export function waitingFor(snapshot, turnSlot) {
  const colour = colourName(snapshot.turn);
  const name = turnSlot && snapshot.seats && snapshot.seats[turnSlot] ? String(snapshot.seats[turnSlot].nickname || "").trim() : "";
  return name ? `Waiting for ${name} (${colour}) to move` : `Waiting for ${colour} to move`;
}

/**
 * 2026-11-23: who made the last move, for the board's highlight: "self" for the
 * viewer's own move (and every pass-along move), "opponent" for the other side's
 * (every move for a watcher), null without a last move.
 */
function lastMoveByOf(snapshot, seat, passAlong) {
  if (typeof snapshot.lastMove !== "string" || !snapshot.lastMove) return null;
  if (passAlong) return "self";
  if (!seat) return "opponent";
  return otherColour(snapshot.turn) === snapshot.colour ? "self" : "opponent";
}

/** BR3.4: one status, chosen in this order; the text always carries the state. */
function statusOf(snapshot, ctx, seat, yourMove) {
  if (snapshot.status === "finished") {
    const title = endTitle(snapshot.endReason);
    const winner = winnerOf(snapshot.result);
    const outcome = winner ? `${colourName(winner)} wins` : "Draw";
    const sub = seat ? `${outcome}. Colours swap if you play again.` : outcome;
    const text = title === FALLBACK_TITLE ? FALLBACK_TITLE : `${FALLBACK_TITLE} — ${title}`;
    return { text, sub, tone: "surface", dot: null };
  }
  if (ctx.connection === "paused") { // live.js: nobody used the page for a while
    return { text: STATUS_TEXT.paused, sub: "Tap anywhere to see the latest move.", tone: "surface", dot: "hollow" };
  }
  if (ctx.connection === "reconnecting") {
    return { text: STATUS_TEXT.reconnecting, sub: "Your game is safe. Trying again…", tone: "surface", dot: "hollow" };
  }
  // Still waiting for a friend, also when a pass-along or computer game was left mid-game.
  const alone = snapshot.mode === "waiting" && presenceOf(snapshot, "B") === "empty";
  if (snapshot.status === "waiting" || alone) {
    const sub = alone && snapshot.status !== "waiting" ? "They continue from this position." : null;
    return { text: seat ? STATUS_TEXT.waiting : STATUS_TEXT.waitingWatcher, sub, tone: "surface", dot: null };
  }
  const mover = otherColour(snapshot.turn);
  const san = lastSan(snapshot.moveList);
  const played = san ? `${colourName(mover)} played ${san}` : null;
  if (!seat && snapshot.mode === "online") { // 2026-11-23: say plainly that this device only watches
    const turn = `${colourName(snapshot.turn)} to move${snapshot.check ? " (in check)" : ""}`;
    return { text: STATUS_TEXT.watching, sub: played ? `${played}. ${turn}.` : `${turn}.`, tone: "surface", dot: null };
  }
  if (yourMove) {
    return snapshot.check
      ? { text: STATUS_TEXT.check, sub: played, tone: "baize", dot: "red" }
      : { text: STATUS_TEXT.yourMove, sub: played, tone: "baize", dot: "solid" };
  }
  const turnSlot = slotOfColour(snapshot, snapshot.turn);
  const away = turnSlot && ["away", "abandoned"].includes(presenceOf(snapshot, turnSlot));
  const extra = [];
  if (snapshot.check) extra.push(`${colourName(snapshot.turn)} is in check`);
  if (away) {
    const seat = snapshot.seats[turnSlot];
    const seen = lastSeenPhrase(seat && seat.lastSeenSeconds);
    const who = (seat && String(seat.nickname || "").trim()) || colourName(snapshot.turn);
    extra.push(seen ? `${who} was last seen ${seen}` : `${colourName(snapshot.turn)} is away`);
  }
  return {
    text: waitingFor(snapshot, turnSlot),
    sub: extra.length ? extra.join(" · ") : null,
    tone: "surface",
    dot: away ? "hollow" : "hourglass", // an hourglass until the opponent answers
  };
}

/** P2 U4 BR8.2: a playing computer game's status while the computer is unavailable or to move, else null. */
function computerStatus(snapshot, ctx, yourMove) {
  if (snapshot.status !== "playing" || ctx.connection !== "open") return null;
  const computer = snapshot.computer;
  if (computer.state === "unavailable") return { text: computerStatusText(computer), sub: null, tone: "surface", dot: "hollow" };
  if (yourMove) return null;
  const san = lastSan(snapshot.moveList);
  const played = san ? `${colourName(otherColour(snapshot.turn))} played ${san}` : null;
  return { text: computerStatusText(computer) || "Waiting for the computer", sub: played, tone: "surface", dot: "hourglass" };
}

function computerViewOf(snapshot, seat, ctx) {
  const controls = computerControls(snapshot, { watching: !seat, hintPending: Boolean(ctx.hintPending) });
  const hint = ctx.hint;
  const showHint = Boolean(hint) && hint.version === snapshot.version && controls.hint.show
    && snapshot.status === "playing" && snapshot.colour === snapshot.turn;
  return {
    label: opponentLabel(snapshot.computer.level || snapshot.computerLevel),
    controls,
    hint: showHint ? { from: hint.from, to: hint.to, san: hint.san || null } : null,
    noAnswer: Boolean(ctx.noAnswer) && seat && snapshot.status === "playing",
  };
}

/**
 * BR3.7: claim buttons only while valid. Issue #2: computerInstead ("Play the
 * computer instead") shows exactly when the claim-win button does (FR1.1); both
 * are gone once the computer plays the opponent's side (FR5.3).
 */
function claimsOf(snapshot, seat, yourMove) {
  const playing = snapshot.status === "playing";
  if (snapshot.mode === "computer") { // BR3.6
    return { draw: null, drawLabel: null, win: false, winLabel: CLAIM_WIN_LABEL, computerInstead: false, computerInsteadLabel: COMPUTER_INSTEAD_LABEL };
  }
  let draw = null;
  if (playing && yourMove && snapshot.claimableDraw) {
    draw = Object.hasOwn(CLAIM_DRAW_LABELS, snapshot.claimableDrawReason) ? snapshot.claimableDrawReason : "unknown";
  }
  const win = Boolean(playing && seat && presenceOf(snapshot, otherSlot(snapshot.slot)) === "abandoned");
  return { draw, drawLabel: draw ? CLAIM_DRAW_LABELS[draw] : null, win, winLabel: CLAIM_WIN_LABEL,
    computerInstead: win, computerInsteadLabel: COMPUTER_INSTEAD_LABEL };
}

/** BR3.5: scoresheet rows, the newest move and the result cell. */
function scoresheetOf(snapshot) {
  const rows = (Array.isArray(snapshot.moveList) ? snapshot.moveList : []).map((row) => ({
    number: row.number,
    white: row.white || "",
    black: row.black || "",
  }));
  const last = rows.length ? rows[rows.length - 1] : null;
  const latest = last ? { row: rows.length - 1, side: last.black ? "black" : "white" } : null;
  const result = snapshot.status === "finished" ? resultText(snapshot.result) : null;
  return { rows, latest, result };
}

/** BR3.6: the score per player, using the viewer's slot. */
function scoreOf(snapshot, seat) {
  const score = snapshot.score || { A: 0, B: 0, draws: 0 };
  const left = seat ? { label: "You", wins: score[snapshot.slot] || 0 } : { label: "Player A", wins: score.A || 0 };
  const right = seat ? { label: "Opponent", wins: score[otherSlot(snapshot.slot)] || 0 } : { label: "Player B", wins: score.B || 0 };
  const draws = score.draws || 0;
  if (snapshot.mode === "computer") {
    const line = scoreLine(score); // P2 U4: the player against the computer at this level
    return { left: { label: "You", wins: score.A || 0 }, right: { label: "Computer", wins: score.B || 0 }, draws, text: line, line };
  }
  const text = `${left.label} ${left.wins} · ${right.label} ${right.wins} · Draws ${draws}`;
  return { left, right, draws, text, line: `Room score: ${text}` };
}

/** "You (Alice)", "Opponent (Bob)", "Player A (Alice)": the seat's nickname in brackets when known. */
function playersOf(snapshot, seat) {
  const names = {};
  const computerName = snapshot.mode === "computer" ? opponentLabel(snapshot.computerLevel) : null;
  for (const slot of ["A", "B"]) {
    const colour = snapshot.seats && snapshot.seats[slot] ? snapshot.seats[slot].colour : slot === "A" ? "white" : "black";
    const nickname = snapshot.seats && snapshot.seats[slot] ? String(snapshot.seats[slot].nickname || "").trim() : "";
    const withName = (label) => (nickname ? `${label} (${nickname})` : label);
    if (computerName && slot === "B") names[colour] = computerName;
    else if (seat) names[colour] = withName(slot === snapshot.slot ? "You" : "Opponent");
    else names[colour] = withName(`Player ${slot}`);
  }
  return { white: names.white || "White", black: names.black || "Black" };
}

/** BR4.3: the rematch button state from the snapshot's rematch field and the viewer's slot. */
function rematchOf(snapshot, seat) {
  if (!seat) return "none";
  const rematch = snapshot.rematch || { state: "none", requestedBy: null };
  if (rematch.state === "lapsed") return "lapsed";
  if (rematch.state === "pending") return rematch.requestedBy === snapshot.slot ? "waiting" : "opponentReady";
  return "offer";
}

function shareTextOf(snapshot, seat, title) {
  const winner = winnerOf(snapshot.result);
  if (seat && winner) {
    const won = snapshot.colour === winner;
    const how = snapshot.endReason === "checkmate" ? "by checkmate" : snapshot.endReason === "abandoned" ? "(my opponent left)" : `(${title})`;
    return `I ${won ? "won" : "lost"} ${how} on JustChess`;
  }
  return `${title} on JustChess`;
}

/** BR4.2: the overlay names the reason, the winner and the decisive move. */
function overlayOf(snapshot, seat) {
  if (snapshot.status !== "finished") return null;
  let title = endTitle(snapshot.endReason);
  const winner = winnerOf(snapshot.result);
  const san = lastSan(snapshot.moveList);
  let subtitle = "Draw";
  if (winner) {
    subtitle = snapshot.endReason === "abandoned" || !san ? `${colourName(winner)} wins` : `${colourName(winner)} wins with ${san}`;
    const winningSlot = slotOfColour(snapshot, winner);
    const losingSlot = winningSlot === "A" ? "B" : "A";
    const nameOf = slot => snapshot.mode === "computer" && slot === "B" ? "Computer" : snapshot.seats?.[slot]?.nickname || "Your opponent";
    if (seat && snapshot.mode !== "pass_along") {
      const won = snapshot.colour === winner;
      title = won ? "You won!" : "You lost";
      subtitle = won ? `You beat ${nameOf(losingSlot)}. ${subtitle}. ${endTitle(snapshot.endReason)}.`
        : `${nameOf(winningSlot)} won. ${subtitle}. ${endTitle(snapshot.endReason)}.`;
    }
  }
  return {
    title,
    subtitle,
    rematch: rematchOf(snapshot, seat),
    shareText: shareTextOf(snapshot, seat, title),
    share: snapshot.mode !== "computer", // P2 U4 BR8.2: no share controls against the computer
  };
}

/** Notice keys from the screen state to their sentences. */
export function noticeText(notice) {
  if (!notice || typeof notice.key !== "string") return null;
  if (notice.key === "staleSeat") {
    return notice.colour === "white" || notice.colour === "black"
      ? `Your old seat had expired, so you joined as ${notice.colour}.`
      : "Your old seat had expired, so you joined with a new seat.";
  }
  return Object.hasOwn(NOTICES, notice.key) ? NOTICES[notice.key] : null;
}

const NOTICE_ACTIONS = Object.freeze({ seatsTaken: "startNew", notificationsOff: "notifications", notificationsBlocked: "dismiss" });

function noticesOf(ctx, snapshot) {
  const over = snapshot.status === "finished"; // nothing more to be notified of
  return (ctx.notices || [])
    .filter((notice) => !over || !["notificationsOff", "notificationsBlocked"].includes(notice.key))
    .map((notice) => ({ key: notice.key, text: noticeText(notice), action: NOTICE_ACTIONS[notice.key] || null }))
    .filter((notice) => notice.text);
}

export function viewModel(snapshot, ctx = {}) {
  validateSnapshot(snapshot);
  const context = { connection: "open", watching: false, notices: [], ...ctx };
  const seat = isSeat(snapshot, context);
  const playing = snapshot.status === "playing";
  const passAlong = passAlongSeat(snapshot, seat);
  const computerRoom = snapshot.mode === "computer" && Boolean(snapshot.computer) && typeof snapshot.computer === "object";
  const yourMove = seat && playing && (snapshot.colour === snapshot.turn || passAlong);
  const computerDown = computerRoom && snapshot.computer.state === "unavailable"; // BR5.5: no moves while it can't answer
  const saved = savedOf(snapshot, seat, context);
  // Pass-along is played on this device, with or without a connection (local/local-play.js).
  const interactive = yourMove && (passAlong || context.connection === "open") && !computerDown && !saved.watch; // watching: take over first
  const status = (saved.watch && watchStatus(snapshot, saved.watch))
    || (passAlong && passAlongStatus(snapshot, context))
    || (computerRoom && computerStatus(snapshot, context, yourMove))
    || statusOf(snapshot, context, seat, yourMove);
  return {
    board: {
      fen: snapshot.fen,
      orientation: seat && snapshot.colour === "black" ? "black" : "white",
      legalMoves: interactive && Array.isArray(snapshot.legalMoves) ? [...snapshot.legalMoves] : [],
      lastMove: typeof snapshot.lastMove === "string" ? snapshot.lastMove : null,
      lastMoveBy: lastMoveByOf(snapshot, seat, passAlong),
      check: Boolean(snapshot.check),
      interactive,
      faceToFace: passAlong,
    },
    playing,
    dimmed: context.connection !== "open" && !passAlong && !(context.connection === "paused" && snapshot.status === "finished"), // the last known board may be behind
    status,
    claims: claimsOf(snapshot, seat, yourMove),
    scoresheet: scoresheetOf(snapshot),
    score: scoreOf(snapshot, seat),
    players: playersOf(snapshot, seat),
    overlay: overlayOf(snapshot, seat),
    notices: noticesOf(context, snapshot),
    yourMove,
    seat,
    passAlong: controlsFor(snapshot, { watching: !seat }),
    joinRequest: joinRequestOf(snapshot, seat),
    takeover: takeoverOf(snapshot, seat, context),
    computer: computerRoom ? computerViewOf(snapshot, seat, context) : null,
    saved,
  };
}

/**
 * Saved positions (2026-11-26): what the game screen shows about them.
 *
 *   canSave    a seated player in a playing game may save the position (FR1.1)
 *   origin     "From saved: <name>" when the game started from a saved position (FR5.3, FR6.2)
 *   canReset   "Back to the saved position" is offered: a seat, playing, moves since it, not online (FR5.2)
 *   watch      while the computer plays both sides for this seat: { paused, line, turn } (FR7.1-FR7.3), else null
 *
 * ctx.watchPaused and ctx.bestLine come from the page (app.js).
 */
export function savedOf(snapshot, seat, ctx = {}) {
  const origin = snapshot && snapshot.origin && typeof snapshot.origin === "object" ? snapshot.origin : null;
  const playing = snapshot.status === "playing";
  const plies = plyCount(snapshot.moveList);
  return {
    canSave: Boolean(seat) && playing,
    origin: origin ? `From saved: ${origin.name}` : null,
    canReset: Boolean(origin && seat && playing && origin.canReset && plies > origin.plies),
    watch: origin && origin.autoplay && seat && playing
      ? { paused: Boolean(ctx.watchPaused), line: Array.isArray(ctx.bestLine) ? ctx.bestLine : null, turn: snapshot.turn }
      : null,
  };
}

function watchStatus(snapshot, watch) {
  const played = lastSan(snapshot.moveList);
  const turn = `${colourName(snapshot.turn)} to move`;
  return {
    text: watch.paused ? "Paused: the computer plays both sides" : "The computer plays both sides",
    sub: played ? `${played}. ${turn}.` : `${turn}.`,
    tone: "surface",
    dot: watch.paused ? null : "hourglass",
  };
}

/**
 * The live-region sentence for what changed between two snapshots, or null.
 * "White played d4. Your move." / "You played e4." / a game end / a new game.
 * viewerColour is null for a watcher.
 */
export function announcement(previous, next, viewerColour = null) {
  if (!next) return null;
  if (previous && next.game > previous.game) {
    return viewerColour ? `New game. You play ${viewerColour}.` : "New game.";
  }
  if (!previous || previous.game !== next.game) return null;
  const parts = [];
  const before = plyCount(previous.moveList);
  const after = plyCount(next.moveList);
  if (after > before) {
    const san = lastSan(next.moveList);
    const mover = otherColour(next.turn);
    if (viewerColour === mover) parts.push(`You played ${san}.`);
    else parts.push(`${colourName(mover)} played ${san}.`);
    if (next.status === "playing" && viewerColour && viewerColour === next.turn) {
      parts.push(next.check ? "Check. Your move." : "Your move.");
    }
  }
  if (previous.status !== "finished" && next.status === "finished") {
    const title = endTitle(next.endReason);
    const winner = winnerOf(next.result);
    parts.push(`Game over — ${title}. ${winner ? `${colourName(winner)} wins.` : "Draw."}`);
  } else if (previous.mode === "computer" && previous.standIn && next.mode === "online") {
    // checked before "joined": a person taking the computer's seat is a take-over (FR4.3, issue #2)
    parts.push("Your friend took over from the computer.");
  } else if (["empty", "computer"].includes(presenceOf(previous, "B")) && !["empty", "computer"].includes(presenceOf(next, "B"))) {
    parts.push("Your opponent joined."); // a person took seat B (never pass-along or the computer)
  } else if (previous.mode === "online" && next.mode === "computer" && next.replaced) {
    parts.push(REPLACED_ANNOUNCEMENT); // issue #2: the computer took over from the opponent who left
  }
  return parts.length ? parts.join(" ") : null;
}
