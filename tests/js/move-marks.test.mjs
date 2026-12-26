// The arrow of the last move and of a danger: static/js/board/move-marks.js (geometry only; drawn in the browser tests).
import { test } from "node:test";
import assert from "node:assert/strict";

import { isOpenLine, trailShape } from "../../static/js/board/move-marks.js";

test("the arrow runs from the centre of one square to the edge of the other, for both sides of the board", () => {
  const up = trailShape("e2", "e4", "white");
  assert.deepEqual([up.dot.cx, up.dot.cy], [56.25, 81.25]);
  assert.deepEqual(up.head[0], [56.25, 62.5], "the tip stops at e4's edge, so the piece stays clear");
  assert.equal(up.shaft.y2, 66.1);
  const down = trailShape("e2", "e4", "black");
  assert.deepEqual([down.dot.cx, down.dot.cy, down.head[0]], [43.75, 18.75, [43.75, 37.5]]);
});

test("a line is open when nothing stands between; a knight always jumps", () => {
  assert.equal(isOpenLine("a1", "a8", {}), true);
  assert.equal(isOpenLine("a1", "a8", { a4: "P" }), false);
  assert.equal(isOpenLine("c1", "g5", { e3: "p" }), false);
  assert.equal(isOpenLine("c1", "g5", { c1: "B", g5: "n" }), true, "the ends do not count");
  assert.equal(isOpenLine("g1", "f3", { g2: "P", f2: "P" }), true);
});
