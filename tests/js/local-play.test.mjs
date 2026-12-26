// Pass-along without internet: static/js/local/local-play.js and local-game.js against a small fake server
// that keeps the same rules, versions and answers as justchess/api.py.
import { test } from "node:test";
import assert from "node:assert/strict";

import { GAME_KEY_PREFIX, createLocalPlay, isLocalCode } from "../../static/js/local/local-play.js";
import { afterClaim, afterMove, afterPlayAgain, check, covers, startSnapshot } from "../../static/js/local/local-game.js";
import { sansOf } from "../../static/js/local/rules.js";

const CODE = "K7Q2PX";
const TOKEN = "seat-token-abcdefghijklmnop";
const plain = (value) => JSON.parse(JSON.stringify(value));

function memoryStorage() {
  const data = new Map();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    key: (index) => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  };
}

/** Timers that run only when told to. */
function handTimers() {
  const pending = new Map();
  let next = 1;
  return {
    pending,
    setTimeout: (task, delay) => (pending.set(next, { task, delay }), next++),
    clearTimeout: (id) => pending.delete(id),
    async run() {
      const due = [...pending.values()];
      pending.clear();
      due.forEach(({ task }) => task());
      await settled();
    },
  };
}

const settled = () => new Promise((resolve) => { setImmediate(() => setImmediate(resolve)); });

function fakeServer() {
  const server = {
    online: true, loseAnswers: 0, calls: [], rooms: new Map([[CODE, { ...startSnapshot(CODE), version: 1 }]]), created: 0,
  };
  const room = (code) => server.rooms.get(code);
  const refused = (code, message) => ({ ok: false, status: 409, message, snapshot: plain(room(code)) });
  async function answer(name, code, action) {
    if (!server.online) return { ok: false, status: 0 };
    server.calls.push(name);
    if (code && !room(code)) return { ok: false, status: 404, message: "No such room" };
    const result = action();
    if (server.loseAnswers > 0) {
      server.loseAnswers -= 1;
      return { ok: false, status: 0 };
    }
    return result;
  }
  const change = (code, next) => (server.rooms.set(code, next), { ok: true, status: 200, data: plain(next) });
  server.api = {
    createRoom: () => answer("create", null, () => {
      server.created += 1;
      const code = `NEW00${server.created}`;
      server.rooms.set(code, { ...startSnapshot(code), mode: "waiting", status: "waiting", colour: "black" });
      return { ok: true, status: 201, data: { code, token: TOKEN, slot: "A" } };
    }),
    setMode: (code, token, mode) => answer("mode", code, () => change(code, { ...room(code), mode, status: "playing", version: 1 })),
    switchSide: (code, token, colour) => answer("side", code, () => change(code, { ...room(code), colour, version: room(code).version + 1 })),
    state: (code) => answer("state", code, () => ({ ok: true, status: 200, data: plain(room(code)) })),
    move: (code, token, uci, version) => answer(`move ${uci}`, code, () => {
      if (room(code).status !== "playing") return refused(code, "This game is over");
      if (version !== room(code).version) return refused(code, "The board changed");
      try {
        return change(code, afterMove(room(code), uci));
      } catch {
        return { ok: false, status: 400, message: "Illegal move" };
      }
    }),
    claimDraw: (code) => answer("claim", code, () => (room(code).status === "playing" && room(code).claimableDraw
      ? change(code, afterClaim(room(code))) : refused(code, "No draw to claim"))),
    rematch: (code) => answer("again", code, () => (room(code).status === "finished"
      ? change(code, afterPlayAgain(room(code))) : refused(code, "Finish this game first"))),
  };
  return server;
}

function device(server, { storage = memoryStorage(), seatMap = new Map([[CODE, { token: TOKEN, slot: "A" }]]) } = {}) {
  const log = { snapshots: [], conflicts: [], refused: [], rooms: [] };
  const timers = handTimers();
  const seats = { get: (code) => seatMap.get(code) || null, set: (code, seat) => seatMap.set(code, seat) };
  let clock = 1000;
  const local = createLocalPlay({
    api: server.api, seats, storage, timers, now: () => (clock += 1),
    onSnapshot: (code, snapshot) => log.snapshots.push([code, snapshot]),
    onConflict: (code) => log.conflicts.push(code),
    onRefused: (code, answer) => log.refused.push([code, answer.status]),
    onRoom: (from, to, token) => log.rooms.push([from, to, token]),
  });
  return { local, log, timers, storage, seatMap };
}

function playAll(local, code, moves) {
  return moves.reduce((_, uci) => local.play(code, uci), null);
}

const same = (a, b) => assert.deepEqual([sansOf(a.moveList), a.game, a.status, a.fen, a.result], [sansOf(b.moveList), b.game, b.status, b.fen, b.result]);

test("the local snapshot carries the server's fields for a move, a capture, checkmate and the next game", () => {
  assert.equal(covers(startSnapshot(CODE)), true);
  assert.equal(covers({ ...startSnapshot(CODE), mode: "online" }), false);
  assert.equal(covers({ ...startSnapshot(CODE), slot: null }), false);
  let snapshot = startSnapshot(CODE);
  for (const uci of ["e2e4", "d7d5", "e4d5"]) snapshot = afterMove(snapshot, uci);
  assert.deepEqual(snapshot.lastCapture, { piece: "p", square: "d5" });
  assert.deepEqual([snapshot.turn, snapshot.lastMove, snapshot.version, snapshot.legalMoves.includes("d8d5")], ["black", "e4d5", 3, true]);
  assert.throws(() => afterMove(snapshot, "e1e5"));
  assert.throws(() => afterPlayAgain(snapshot), TypeError);
  let mate = startSnapshot(CODE);
  for (const uci of ["f2f3", "e7e5"]) mate = afterMove(mate, uci);
  assert.deepEqual(check(mate, "g2g4").warning, { kind: "mate_in_one", move: "g4", mate: "Qh4#", reply: { from: "d8", to: "h4" } });
  for (const uci of ["g2g4", "d8h4"]) mate = afterMove(mate, uci);
  assert.deepEqual([mate.status, mate.endReason, mate.result, mate.legalMoves], ["finished", "checkmate", "0-1", []]);
  const again = afterPlayAgain(mate);
  assert.deepEqual([again.game, again.colour, again.seats.A.colour, again.status, again.moveList], [2, "black", "black", "playing", []]);
  const saved = afterPlayAgain({ ...mate, origin: { plies: 2 } });
  assert.deepEqual([sansOf(saved.moveList), saved.lastMove, saved.turn], [["f3", "e5"], "e7e5", "white"]);
});

test("with a connection every move goes to the server at once", async () => {
  const server = fakeServer();
  const { local, log } = device(server);
  local.take(plain(server.rooms.get(CODE)));
  const shown = local.play(CODE, "e2e4");
  assert.deepEqual(sansOf(shown.moveList), ["e4"], "shown before the server answers");
  assert.equal(await local.flush(CODE), true);
  same(server.rooms.get(CODE), shown);
  assert.equal(log.snapshots.length, 1);
  assert.equal(local.isWaiting(CODE), false);
});

test("without a connection the game goes on, survives a reload, and is sent in order afterwards", async () => {
  const server = fakeServer();
  const first = device(server);
  first.local.take(plain(server.rooms.get(CODE)));
  server.online = false;
  playAll(first.local, CODE, ["f2f3", "e7e5", "g2g4", "d8h4"]);
  first.local.playAgain(CODE);
  const last = first.local.play(CODE, "e2e4");
  await settled();
  assert.equal(first.local.isWaiting(CODE), true);
  assert.equal(server.rooms.get(CODE).version, 1, "nothing reached the server");

  const { local, log, timers } = device(server, { storage: first.storage }); // the page is loaded again
  same(local.get(CODE), last);
  assert.deepEqual(local.unsent().map(({ code }) => code), [CODE]);
  local.wake();
  await settled();
  assert.equal(local.isWaiting(CODE), true);
  server.online = true;
  await timers.run(); // the retry
  assert.equal(await local.flush(CODE), true);
  assert.deepEqual(server.calls, ["move f2f3", "move e7e5", "move g2g4", "move d8h4", "again", "move e2e4"]);
  same(server.rooms.get(CODE), last);
  assert.deepEqual([log.conflicts, local.unsent()], [[], []]);
});

test("an answer lost on the way does not play a move twice", async () => {
  const server = fakeServer();
  const { local, log } = device(server);
  local.take(plain(server.rooms.get(CODE)));
  server.loseAnswers = 1;
  local.play(CODE, "e2e4");
  assert.equal(await local.flush(CODE), false);
  local.play(CODE, "e7e5");
  assert.equal(await local.flush(CODE), true);
  assert.deepEqual(sansOf(server.rooms.get(CODE).moveList), ["e4", "e5"]);
  assert.deepEqual(log.conflicts, []);
});

test("the server's messages: older ones wait, a version change alone is followed, another game wins with a notice", async () => {
  const server = fakeServer();
  const { local, log } = device(server);
  const start = plain(server.rooms.get(CODE));
  local.take(start);
  server.online = false;
  playAll(local, CODE, ["e2e4", "e7e5"]);
  await settled();
  assert.equal(local.take({ ...start, version: 4, joinRequest: null }), null, "behind: this device's position stays");
  server.rooms.set(CODE, { ...start, version: 4 });
  server.online = true;
  assert.equal(await local.flush(CODE), true, "a version bump elsewhere does not lose the moves");
  assert.deepEqual(sansOf(server.rooms.get(CODE).moveList), ["e4", "e5"]);

  server.online = false;
  local.play(CODE, "g1f3");
  await settled();
  const elsewhere = afterMove(server.rooms.get(CODE), "f1c4"); // played on another device meanwhile
  server.rooms.set(CODE, elsewhere);
  server.online = true;
  assert.equal(await local.flush(CODE), true);
  assert.deepEqual(log.conflicts, [CODE]);
  same(local.get(CODE), elsewhere);
  same(log.snapshots.at(-1)[1], elsewhere);
});

test("leaving pass-along or losing the seat ends the local game", async () => {
  const server = fakeServer();
  const { local, log, storage } = device(server);
  local.take(plain(server.rooms.get(CODE)));
  assert.ok(storage.data.has(GAME_KEY_PREFIX + CODE));
  const waiting = { ...plain(server.rooms.get(CODE)), mode: "waiting" };
  assert.equal(local.take(waiting), waiting);
  assert.equal(local.get(CODE), null);
  assert.equal(storage.data.size, 0);
  local.take(plain(server.rooms.get(CODE)));
  server.rooms.delete(CODE);
  local.play(CODE, "e2e4");
  assert.equal(await local.flush(CODE), false);
  assert.deepEqual([log.refused, local.get(CODE)], [[[CODE, 404]], null]);
});

test("a game started without internet gets a room, White's side and its moves once the server is reached", async () => {
  const server = fakeServer();
  server.online = false;
  const { local, log, timers, seatMap, storage } = device(server);
  const { code } = local.start();
  assert.ok(isLocalCode(code) && !isLocalCode(CODE));
  playAll(local, code, ["e2e4", "e7e5"]);
  await settled();
  assert.equal(local.isWaiting(code), true);
  server.online = true;
  server.loseAnswers = 0;
  await timers.run();
  await settled();
  const [[from, to, token]] = log.rooms;
  assert.deepEqual([from, token, server.created, seatMap.get(to).token], [code, TOKEN, 1, TOKEN]);
  assert.equal(await local.flush(to), true);
  assert.deepEqual([sansOf(server.rooms.get(to).moveList), server.rooms.get(to).colour], [["e4", "e5"], "white"]);
  assert.deepEqual([local.get(code), local.unsent(), [...storage.data.keys()]], [null, [], [GAME_KEY_PREFIX + to]]);
});

test("a malformed kept game or one without a seat is removed", () => {
  const storage = memoryStorage();
  storage.setItem(`${GAME_KEY_PREFIX}AAAAAA`, "{oops");
  storage.setItem(`${GAME_KEY_PREFIX}BBBBBB`, JSON.stringify({ snapshot: startSnapshot("BBBBBB"), queue: [], lines: {}, savedAt: 1 }));
  storage.setItem("justchess.other", "kept");
  device(fakeServer(), { storage });
  assert.deepEqual([...storage.data.keys()], ["justchess.other"]);
});
