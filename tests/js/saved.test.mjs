// Tests for saved positions in the client (2026-11-26): training/saved.js, view-model.js savedOf,
// api.js position calls, computer.js shouldResume while watching, and the hub's Saved tab id.
import { test } from "node:test";
import assert from "node:assert/strict";

import { createApi } from "../../static/js/api.js";
import { shouldResume } from "../../static/js/computer.js";
import { TAB_IDS, createTabRegistry } from "../../static/js/training/hub-tabs.js";
import {
  ACTIONS, EMPTY_NOTE, SAVED_TAB, countText, positionSubtitle, recommendedColour, savedLoader, savedRows,
} from "../../static/js/training/saved.js";
import { savedOf, viewModel } from "../../static/js/view-model.js";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const POSITION = {
  id: "abc123DEF456", name: "Move 2, White to move, vs the computer (Beginner), 26 Nov", fen: START, colour: "black",
  sideToMove: "white", opponent: "the computer (Beginner)", plies: 2, createdAt: Date.UTC(2026, 10, 26, 12) / 1000,
};

function snap(overrides = {}) {
  return {
    code: "ABC123", game: 1, fen: START, turn: "white", status: "playing", endReason: null, result: null, check: false,
    moveList: [{ number: 1, white: "e4", black: "a5" }], lastMove: "a7a5", version: 3, claimableDraw: false,
    claimableDrawReason: null,
    seats: { A: { presence: "connected", colour: "white" }, B: { presence: "computer", colour: "black" } },
    score: { A: 0, B: 0, draws: 0 }, rematch: { state: "none", requestedBy: null }, slot: "A", colour: "white",
    legalMoves: ["d2d4"], mode: "computer",
    computer: { state: "idle", queuePosition: null, reason: null, level: "beginner", available: true, message: null },
    origin: null,
    ...overrides,
  };
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, headers: { get: () => "application/json" }, json: async () => body };
}

test("the subtitle names the side to move, the opponent and the day (FR3.1)", () => {
  assert.equal(positionSubtitle(POSITION), "White to move · vs the computer (Beginner) · 26 Nov");
});

test("the start dialog recommends the colour the player had when saving (FR4.1)", () => {
  assert.equal(recommendedColour(POSITION), "black");
  assert.equal(recommendedColour({ colour: "nonsense" }), "white");
});

test("each row offers watch, play the computer, play a friend, rename and delete (FR3, FR5-FR7)", () => {
  const seen = [];
  const rows = savedRows([POSITION], (key, position) => seen.push([key, position.id]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, POSITION.name);
  assert.deepEqual(rows[0].actions.map((action) => action.key), ["watch", "computer", "friend", "rename", "delete"]);
  rows[0].actions[3].onAction();
  assert.deepEqual(seen, [["rename", POSITION.id]]);
  assert.equal(ACTIONS.length, 5);
  assert.equal(countText(1), "1 saved position");
  assert.equal(countText(3), "3 saved positions");
});

test("the Saved tab loads the list, shows a hint when empty and reports a failure", async () => {
  const listed = await savedLoader({ positionsApi: { listPositions: async () => ({ ok: true, data: { positions: [POSITION] } }) } });
  assert.equal(listed.rows.length, 1);
  assert.equal(listed.countText, "1");
  const empty = await savedLoader({ positionsApi: { listPositions: async () => ({ ok: true, data: { positions: [] } }) } });
  assert.equal(empty.note, EMPTY_NOTE);
  const failed = await savedLoader({ positionsApi: { listPositions: async () => ({ ok: false, message: "Offline" }) } });
  assert.equal(failed.error, "Offline");
  assert.ok(TAB_IDS.includes("saved"));
  const registry = createTabRegistry();
  registry.registerTab(SAVED_TAB);
  assert.equal(registry.tabs().at(-1).id, "saved", "Saved comes last on the Training page");
});

test("savedOf: save while playing, the origin label, reset only after moves and not online (FR1.1, FR5.2, FR5.3, FR6.2)", () => {
  assert.equal(savedOf(snap(), true).canSave, true);
  assert.equal(savedOf(snap({ status: "finished" }), true).canSave, false);
  assert.equal(savedOf(snap(), false).canSave, false, "a watcher cannot save");
  const origin = { name: "My spot", plies: 2, autoplay: false, canReset: true };
  assert.equal(savedOf(snap({ origin }), true).origin, "From saved: My spot");
  assert.equal(savedOf(snap({ origin }), true).canReset, false, "nothing to go back from yet");
  const moved = snap({ origin, moveList: [{ number: 1, white: "e4", black: "a5" }, { number: 2, white: "d4", black: null }] });
  assert.equal(savedOf(moved, true).canReset, true);
  assert.equal(savedOf({ ...moved, origin: { ...origin, canReset: false } }, true).canReset, false);
});

test("watching: the board is not playable, the status says so, and the page does not auto-resume (FR7.1)", () => {
  const watching = snap({ origin: { name: "Spot", plies: 2, autoplay: true, canReset: true } });
  const view = viewModel(watching, { watchPaused: true, bestLine: ["d4", "d5", "c4"] });
  assert.equal(view.board.interactive, false);
  assert.deepEqual(view.saved.watch, { paused: true, line: ["d4", "d5", "c4"], turn: "white" });
  assert.equal(view.status.text, "Paused: the computer plays both sides");
  assert.equal(viewModel(watching).status.text, "The computer plays both sides");
  assert.equal(shouldResume({ ...watching, turn: "black" }), false);
  assert.equal(shouldResume(snap({ turn: "black" })), true, "an ordinary computer game still resumes");
});

test("the position calls send the player token and the right paths (FR1-FR7)", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    return response(200, { positions: [] });
  };
  const api = createApi(fetchImpl, { player: { token: "p".repeat(43), attach: async () => {} } });
  await api.listPositions();
  await api.savePosition("abc123", "seat-token-abcdefghijklmnop");
  await api.renamePosition("id1", "New");
  await api.deletePosition("id1");
  await api.startPosition("id1", "computer", "club", "black");
  await api.resetPosition("ABC123", "seat-token-abcdefghijklmnop", 4);
  await api.takeOverSide("ABC123", "seat-token-abcdefghijklmnop", "white");
  await api.bestLine("ABC123", "seat-token-abcdefghijklmnop");
  assert.deepEqual(calls.map((call) => `${call.method} ${call.url}`), [
    "GET /api/positions", "POST /api/positions", "PATCH /api/positions/id1", "DELETE /api/positions/id1",
    "POST /api/positions/id1/start", "POST /api/rooms/ABC123/reset-position", "POST /api/rooms/ABC123/take-over-side",
    "POST /api/rooms/ABC123/best-line",
  ]);
  for (const call of calls.slice(0, 5)) assert.equal(call.headers["X-Player-Token"], "p".repeat(43));
  assert.deepEqual(calls[1].body, { code: "ABC123", token: "seat-token-abcdefghijklmnop" });
  assert.deepEqual(calls[4].body, { kind: "computer", colour: "black", level: "club" });
  assert.equal(calls[5].headers["X-Player-Token"], undefined, "room calls use the seat token only");
});
