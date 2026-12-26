// The rules and the blunder check on the device give python-chess's answers (static/js/local/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { analyse } from "../../static/js/local/blunder-check.js";
import { createLine, moveListOf, sansOf } from "../../static/js/local/rules.js";

const { games } = JSON.parse(readFileSync(new URL("./fixtures/local-rules.json", import.meta.url), "utf8"));

test("every recorded game plays the same: SAN, captures, position, legal moves, ends and claims", () => {
  const ends = new Set();
  const claims = new Set();
  for (const game of games) {
    const line = createLine();
    game.plies.forEach((ply, index) => {
      const where = `${game.name}, ply ${index + 1}`;
      const { san, capture } = line.play(ply.uci);
      assert.equal(san, ply.san, where);
      assert.deepEqual(capture ? [capture.piece, capture.square] : null, ply.capture, where);
      const facts = line.facts();
      if (ply.fen) assert.equal(facts.fen, ply.fen, where);
      assert.equal(facts.check, ply.check, where);
      if (ply.legal) assert.deepEqual([...facts.legalMoves].sort(), ply.legal, where);
      assert.deepEqual(facts.end ? [facts.end.reason, facts.end.result] : null, ply.end, where);
      assert.equal(facts.claim, ply.claim, where);
      if (ply.end) ends.add(ply.end[0]);
      if (ply.claim) claims.add(ply.claim);
    });
    const again = createLine(sansOf(moveListOf(line.sans))); // from the snapshot's move list
    assert.deepEqual(again.facts(), line.facts(), `${game.name}, replayed from its SAN moves`);
  }
  for (const reason of ["checkmate", "stalemate", "insufficient_material", "fivefold_repetition", "seventyfive_moves"]) {
    assert.ok(ends.has(reason), `the fixture covers ${reason}`);
  }
  assert.deepEqual([...claims].sort(), ["fifty_moves", "threefold"]);
});

test("the blunder check warns exactly as the server does", () => {
  let warned = 0;
  for (const game of games) {
    for (const { ply, uci, warning } of game.judged) {
      const line = createLine(game.plies.slice(0, ply).map((item) => item.san));
      const before = line.chess.fen();
      const answer = analyse(line.chess, uci, { budgetMs: 60_000 });
      assert.deepEqual(answer.warning, warning, `${game.name}, ply ${ply}, ${uci}`);
      assert.equal(line.chess.fen(), before, "the position is left as it was");
      if (warning) warned += 1;
    }
  }
  assert.ok(warned > 100, `${warned} warnings compared`);
});

test("an illegal or malformed move is refused, and the blunder check has a time limit", () => {
  const line = createLine(["e4", "e5"]);
  assert.throws(() => line.play("e4e6"));
  assert.throws(() => line.play("nonsense"), TypeError);
  assert.deepEqual(line.sans, ["e4", "e5"]);
  assert.throws(() => analyse(line.chess, "e4e6"), TypeError);
  const exposed = createLine(["f3", "e5"]);
  let clock = 0;
  const { warning } = analyse(exposed.chess, "g2g4", { budgetMs: 0, now: () => (clock += 1) });
  assert.equal(warning.mate, "Qh4#", "out of time: the warning stands");
});
