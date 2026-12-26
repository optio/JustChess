/**
 * Chess rules on the device, for pass-along without internet (2026-12-26).
 * PURE: the vendored chess.js (vendor/chess.js, pinned) and nothing else.
 *
 * The server's rules are python-chess (justchess/games.py). Everything here
 * must give the same answer, because the server later replays the same moves:
 * tests/js/local-rules.test.mjs compares both on recorded games
 * (tests/js/fixtures/local-rules.json, checked against python-chess by
 * tests/test_local_rules.py).
 *
 *   const line = createLine(sans)     the game so far, from the snapshot's SAN moves
 *   line.play(uci)   -> { san, capture: { piece, square } | null }; throws on an illegal move
 *   line.facts()     -> { fen, turn, check, legalMoves, end: { reason, result } | null,
 *                         claim: "threefold" | "fifty_moves" | null }
 *   line.sans, line.lastUci, line.chess
 *   sansOf(moveList), moveListOf(sans)   the snapshot's numbered rows and back
 *   uciOf(internalMove), squareName(index)
 */

import { Chess } from "../vendor/chess.js";

const UCI = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;
const DRAW = "1/2-1/2";

/** chess.js numbers squares a8 = 0 … h1 = 119 (0x88). */
export function squareName(index) {
  return "abcdefgh"[index & 15] + String(8 - (index >> 4));
}

export function uciOf(move) {
  return squareName(move.from) + squareName(move.to) + (move.promotion || "");
}

export function sansOf(moveList) {
  return (moveList || []).flatMap((row) => [row.white, row.black]).filter((san) => typeof san === "string" && san);
}

export function moveListOf(sans) {
  const rows = [];
  sans.forEach((san, index) => {
    if (index % 2 === 0) rows.push({ number: index / 2 + 1, white: san, black: null });
    else rows[rows.length - 1].black = san;
  });
  return rows;
}

/** What makes two positions the same for repetition: pieces, turn, castling rights, a real en passant square. */
function positionKey(chess) {
  return chess.fen().split(" ").slice(0, 4).join(" ");
}

function halfmoveClock(chess) {
  return Number(chess.fen().split(" ")[4]);
}

export function createLine(sans = []) {
  const chess = new Chess();
  const played = [];
  let lastUci = null;
  const seen = new Map(); // position key -> times it stood on the board
  const count = () => {
    const key = positionKey(chess);
    seen.set(key, (seen.get(key) || 0) + 1);
  };
  count();

  function push(move) {
    const done = chess.move(move, typeof move === "string" ? { strict: true } : undefined);
    played.push(done.san);
    lastUci = done.lan;
    count();
    return done;
  }

  sans.forEach(push);

  function play(uci) {
    const match = UCI.exec(uci);
    if (!match) throw new TypeError(`not a move: ${JSON.stringify(uci)}`);
    const move = push({ from: match[1], to: match[2], promotion: match[3] });
    let capture = null;
    if (move.captured) {
      const letter = move.color === "w" ? move.captured : move.captured.toUpperCase();
      capture = { piece: letter, square: move.isEnPassant() ? move.to[0] + move.from[1] : move.to };
    }
    return { san: move.san, capture };
  }

  function endOf(moves) {
    const check = chess.isCheck();
    if (!moves.length && check) return { reason: "checkmate", result: chess.turn() === "w" ? "0-1" : "1-0" };
    if (chess.isInsufficientMaterial()) return { reason: "insufficient_material", result: DRAW };
    if (!moves.length) return { reason: "stalemate", result: DRAW };
    if (halfmoveClock(chess) >= 150) return { reason: "seventyfive_moves", result: DRAW };
    if (seen.get(positionKey(chess)) >= 5) return { reason: "fivefold_repetition", result: DRAW };
    return null;
  }

  /** The draw the side to move may claim, also one its next move would reach (python-chess can_claim_*). */
  function claimOf(moves) {
    const clock = halfmoveClock(chess);
    const after = (move, test) => {
      chess._makeMove(move);
      try {
        return test();
      } finally {
        chess._undoMove();
      }
    };
    if (moves.length && clock >= 100) return "fifty_moves";
    if (clock >= 99 && moves.some((move) => move.piece !== "p" && !move.captured
      && after(move, () => chess._moves().length > 0))) return "fifty_moves";
    if (seen.get(positionKey(chess)) >= 3) return "threefold";
    const repeated = [...seen.values()].some((times) => times >= 2);
    if (repeated && moves.some((move) => after(move, () => (seen.get(positionKey(chess)) || 0) >= 2))) return "threefold";
    return null;
  }

  return {
    play,
    facts() {
      const moves = chess._moves();
      const end = endOf(moves);
      return {
        fen: chess.fen(),
        turn: chess.turn() === "w" ? "white" : "black",
        check: chess.isCheck(),
        legalMoves: moves.map(uciOf),
        end,
        claim: claimOf(moves),
      };
    },
    get sans() {
      return [...played];
    },
    get lastUci() {
      return lastUci;
    },
    chess,
  };
}
