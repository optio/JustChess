/**
 * A pass-along game played on the device (2026-12-26). PURE: takes a room
 * snapshot, returns the next one, with the fields and rules of the server's
 * (justchess/games.py GameView.snapshot), so the game screen cannot tell them
 * apart. The server gets the same actions later (local-play.js).
 *
 *   covers(snapshot)            seat A of a pass-along room, playing or finished
 *   startSnapshot(code)         a new game that has no room on the server yet
 *   afterMove(snapshot, uci)    throws on an illegal move
 *   afterClaim(snapshot)        the draw the side to move may claim
 *   afterPlayAgain(snapshot)    the next game: colours swapped, from the saved position if there is one
 *   check(snapshot, uci)        the blunder check: { warning, san, version }, as POST /check-move
 */

import { analyse } from "./blunder-check.js";
import { createLine, moveListOf, sansOf } from "./rules.js";

const CLAIMED = { threefold: "threefold_claimed", fifty_moves: "fifty_moves_claimed" };
const NO_REMATCH = Object.freeze({ state: "none", requestedBy: null });
const other = (colour) => (colour === "white" ? "black" : "white");

export function covers(snapshot) {
  return Boolean(snapshot) && snapshot.mode === "pass_along" && snapshot.slot === "A"
    && (snapshot.status === "playing" || snapshot.status === "finished");
}

function requireStatus(snapshot, status) {
  if (!covers(snapshot) || snapshot.status !== status) throw new TypeError(`not a pass-along game that is ${status}`);
}

/** The position's fields; `line` has played every move of the game. */
function position(line) {
  const facts = line.facts();
  const { end } = facts;
  return {
    fen: facts.fen,
    turn: facts.turn,
    check: facts.check,
    status: end ? "finished" : "playing",
    endReason: end ? end.reason : null,
    result: end ? end.result : null,
    moveList: moveListOf(line.sans),
    lastMove: line.lastUci,
    legalMoves: end ? [] : facts.legalMoves,
    claimableDraw: !end && facts.claim !== null,
    claimableDrawReason: end ? null : facts.claim,
  };
}

// The game on the board, kept so that each move does not replay the whole game.
let current = { key: null, line: null };
const keyOf = (snapshot) => `${snapshot.fen} ${sansOf(snapshot.moveList).join(" ")}`;

function lineOf(snapshot) {
  if (current.key !== keyOf(snapshot)) current = { key: keyOf(snapshot), line: createLine(sansOf(snapshot.moveList)) };
  return current.line;
}

export function startSnapshot(code) {
  const seat = (colour, presence) => ({ colour, presence, lastSeenSeconds: null });
  return {
    code, game: 1, version: 0, ...position(createLine()),
    seats: { A: seat("white", "connected"), B: seat("black", "empty") },
    score: { A: 0, B: 0, draws: 0 }, rematch: NO_REMATCH, slot: "A", colour: "white", mode: "pass_along",
    computerLevel: null, lastCapture: null, counted: false, joinRequest: null, computer: null, standIn: false,
    replaced: false, canSwitchSides: false, origin: null,
  };
}

export function afterMove(snapshot, uci) {
  requireStatus(snapshot, "playing");
  const line = lineOf(snapshot);
  const { capture } = line.play(uci); // an illegal move throws and leaves the line as it was
  const next = {
    ...snapshot, ...position(line), version: snapshot.version + 1, lastCapture: capture, canSwitchSides: false, rematch: NO_REMATCH,
  };
  current = { key: keyOf(next), line };
  return next;
}

export function afterClaim(snapshot) {
  requireStatus(snapshot, "playing");
  if (!snapshot.claimableDraw) throw new TypeError("no draw to claim");
  return {
    ...snapshot, status: "finished", endReason: CLAIMED[snapshot.claimableDrawReason], result: "1/2-1/2",
    legalMoves: [], claimableDraw: false, claimableDrawReason: null, version: snapshot.version + 1, rematch: NO_REMATCH,
  };
}

export function afterPlayAgain(snapshot) {
  requireStatus(snapshot, "finished");
  const seeded = sansOf(snapshot.moveList).slice(0, snapshot.origin ? snapshot.origin.plies : 0);
  const { A, B } = snapshot.seats;
  return {
    ...snapshot, ...position(createLine(seeded)), game: snapshot.game + 1, version: 0, colour: other(snapshot.colour),
    seats: { A: { ...A, colour: other(A.colour) }, B: { ...B, colour: other(B.colour) } },
    lastCapture: null, counted: false, canSwitchSides: seeded.length === 0 && Boolean(snapshot.code) && snapshot.code.length === 6,
    rematch: NO_REMATCH,
  };
}

export function check(snapshot, uci, options) {
  return { ...analyse(lineOf(snapshot).chess, uci, options), version: snapshot.version };
}
