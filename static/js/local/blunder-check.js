/**
 * The blunder check on the device, for pass-along without internet (2026-12-26).
 * PURE. A port of justchess/analysis.py, which holds the rules and their reasons
 * (BR1.1-BR1.5: mate in one, hanging piece, only new problems, no alternative,
 * priority); the names follow it so the two can be read side by side.
 * tests/js/local-rules.test.mjs checks both give the same warnings on the
 * positions in tests/js/fixtures/local-rules.json.
 *
 *   analyse(chess, uci, { budgetMs = 250, now }) -> { warning, san }
 *     chess is a chess.js position; it is left as it was. warning has the shape
 *     the check-move route answers with (or null). Throws on an illegal move.
 */

import { Chess } from "../vendor/chess.js";
import { squareName, uciOf } from "./rules.js";

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 1000 };
const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const JUDGED = new Set(["n", "b", "r", "q"]);
const CASTLING = 32 | 64; // chess.js move flags
const EN_PASSANT = 8;
const NULL_MOVE = { flags: 128 };

const value = (type) => (type ? VALUES[type] : 0);
/** python-chess order (a1 = 0 … h8 = 63), for the same tie-breaks. */
const order = (square) => (7 - (square >> 4)) * 8 + (square & 15);

function after(chess, move, task) {
  chess._makeMove(move);
  try {
    return task();
  } finally {
    chess._undoMove();
  }
}

// --- exchanges ---------------------------------------------------------------

function leastValuableCapture(chess, square) {
  let best = null;
  for (const move of chess._moves()) {
    if (move.to !== square || (move.promotion && move.promotion !== "q")) continue;
    if (!best || value(move.piece) < value(best.piece)
      || (value(move.piece) === value(best.piece) && order(move.from) < order(best.from))) best = move;
  }
  return best;
}

function captureValue(chess, move) {
  return value(chess._board[move.to]?.type) + (move.promotion ? value(move.promotion) - 1 : 0);
}

function exchangeGain(chess, square) {
  const move = leastValuableCapture(chess, square);
  if (!move) return 0;
  const gained = captureValue(chess, move);
  return Math.max(0, after(chess, move, () => gained - exchangeGain(chess, square)));
}

function hangingOn(chess, square, offset) {
  if (!chess._attacked(chess._turn, square)) return null;
  const first = leastValuableCapture(chess, square);
  if (!first) return null;
  const piece = chess._board[square].type;
  const gained = captureValue(chess, first);
  return after(chess, first, () => {
    const defended = leastValuableCapture(chess, square) !== null;
    if (gained - exchangeGain(chess, square) <= offset) return null;
    return { square, piece, capturer: first.piece, capturerSquare: first.from, defended };
  });
}

/** Hanging knights, bishops, rooks and queens of the side NOT to move. */
function hangingSet(chess, offsets = new Map()) {
  const found = [];
  for (let square = 0; square < 120; square += 1) {
    if (square & 0x88) continue;
    const piece = chess._board[square];
    if (!piece || piece.color === chess._turn || !JUDGED.has(piece.type)) continue;
    const hanging = hangingOn(chess, square, offsets.get(square) || 0);
    if (hanging) found.push(hanging);
  }
  return found;
}

// --- mate --------------------------------------------------------------------

function matingReplies(chess, { firstOnly }) {
  const mates = [];
  for (const reply of chess._moves()) {
    const mate = after(chess, reply, () => chess.isCheck() && chess._moves().length === 0);
    if (!mate) continue;
    mates.push(reply);
    if (firstOnly) break;
  }
  return mates;
}

const allowsMate = (chess, move) => after(chess, move, () => matingReplies(chess, { firstOnly: true }).length > 0);

// --- before and after ----------------------------------------------------------

function createPosition(chess) {
  let mateBefore = false;
  let hangingBefore = new Set();
  if (!chess.isCheck()) {
    after(chess, NULL_MOVE, () => {
      mateBefore = matingReplies(chess, { firstOnly: true }).length > 0;
      hangingBefore = new Set(hangingSet(chess).map((hanging) => hanging.square));
    });
  }

  /** The "before" squares carried to where those pieces stand after the move. */
  function follow(move) {
    const moved = new Map([[move.from, move.to]]);
    if (move.flags & CASTLING) {
      const rank = move.from & 0x70;
      if (move.to > move.from) moved.set(rank + 7, rank + 5);
      else moved.set(rank, rank + 3);
    }
    return new Set([...hangingBefore].map((square) => moved.get(square) ?? square));
  }

  return {
    mateBefore,
    newHanging(move) {
      const captured = move.flags & EN_PASSANT ? 1 : value(chess._board[move.to]?.type);
      const offsets = new Map([[move.to, captured + (move.promotion ? value(move.promotion) - 1 : 0)]]);
      const before = follow(move);
      if (move.promotion) before.delete(move.to);
      return after(chess, move, () => hangingSet(chess, offsets)).filter((hanging) => !before.has(hanging.square));
    },
  };
}

/** BR1.4: true when no other legal move is free of the problem. Out of time: false, so the warning stands. */
function everyMoveHas(chess, skip, problem, expired) {
  const others = chess._moves().filter((move) => uciOf(move) !== uciOf(skip));
  const loud = (move) => Boolean(move.captured) || after(chess, move, () => chess.isCheck());
  const sorted = [...others.filter((move) => !loud(move)), ...others.filter(loud)];
  for (const move of sorted) {
    if (expired() || !problem(move)) return false;
  }
  return true;
}

function mateWarning(chess, position, move, san, expired) {
  if (position.mateBefore) return null;
  const mates = after(chess, move, () => {
    const legal = chess._moves();
    return matingReplies(chess, { firstOnly: false }).map((reply) => ({ san: chess._moveToSan(reply, legal), reply }));
  });
  if (!mates.length || everyMoveHas(chess, move, (other) => allowsMate(chess, other), expired)) return null;
  mates.sort((a, b) => (a.san < b.san ? -1 : 1));
  const { san: mate, reply } = mates[0];
  return { kind: "mate_in_one", move: san, mate, reply: { from: squareName(reply.from), to: squareName(reply.to) } };
}

function hangingWarning(chess, position, move, san, expired) {
  const found = position.newHanging(move);
  if (!found.length || everyMoveHas(chess, move, (other) => position.newHanging(other).length > 0, expired)) return null;
  const [worst] = found.sort((a, b) => value(b.piece) - value(a.piece) || order(a.square) - order(b.square));
  return {
    kind: "hanging_piece",
    move: san,
    piece: NAMES[worst.piece],
    square: squareName(worst.square),
    capturer: { piece: NAMES[worst.capturer], square: squareName(worst.capturerSquare) },
    defended: worst.defended,
  };
}

export function analyse(chess, uci, { budgetMs = 250, now = () => Date.now() } = {}) {
  const work = new Chess(chess.fen(), { skipValidation: true }); // never the caller's position
  const legal = work._moves();
  const move = legal.find((candidate) => uciOf(candidate) === uci);
  if (!move) throw new TypeError(`${uci} is not legal in ${work.fen()}`);
  const san = work._moveToSan(move, legal);
  const deadline = now() + budgetMs;
  const expired = () => now() >= deadline;
  const position = createPosition(work);
  return { san, warning: mateWarning(work, position, move, san, expired) || hangingWarning(work, position, move, san, expired) };
}
