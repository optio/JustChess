/**
 * Pass-along without internet (2026-12-26): the game is played on the device,
 * kept in long-lived browser storage, and sent to the server when it can be reached.
 *
 *   const local = createLocalPlay({ api, seats, storage, timers, onSnapshot, onRefused, onConflict, onRoom, onChange })
 *   local.take(snapshot)     every snapshot the server sends passes here first; returns the one to
 *                            show, or null while this device is ahead of the server
 *   local.play(code, uci), local.claimDraw(code), local.playAgain(code)
 *                            act on this device at once; return the next snapshot (throw when not allowed)
 *   local.start()            a new game with no room on the server yet; returns its snapshot
 *   local.get(code)          the kept snapshot of a pass-along game, or null
 *   local.unsent()           [{ code, snapshot }] games waiting for a connection, newest first
 *   local.flush(code)        -> Promise<boolean>  send what waits now; true when nothing waits any more
 *   local.wake()             the connection may be back: try every game at once
 *   local.isWaiting(code)    something waits and the last try did not reach the server
 *   local.forget(code)
 *   isLocalCode(code)        a game without a room ("LOCAL-…"): once the server is reached it
 *                            gets a room, and onRoom(oldCode, newCode, token) says so
 *
 * How it stays in step. Every action goes into the game's queue with the point it
 * reaches: (game number, half-moves, over). The queue is sent in order through the
 * ordinary routes (/moves, /claim-draw, /rematch), so the server checks every move
 * again. Whatever the server answers or broadcasts says which point it has reached:
 * the actions up to there are done (also when an answer was lost on the way).
 * The device's moves must continue the server's game. When they do not, the game was
 * played on somewhere else meanwhile: the server's game is shown, the waiting moves
 * are dropped, and onConflict(code) tells the player.
 *
 * Callbacks: onSnapshot(code, snapshot) the server caught up; onRefused(code, answer) the seat or
 * the room is gone; onChange(code) the waiting state changed. Tokens are never logged.
 */

import { afterClaim, afterMove, afterPlayAgain, covers, startSnapshot } from "./local-game.js";
import { sansOf } from "./rules.js";

export const GAME_KEY_PREFIX = "justchess.passalong.";
export const LOCAL_CODE_PREFIX = "LOCAL-";
export const ANSWER_TIMEOUT_MS = 15_000;
export const RETRY_MS = Object.freeze([2000, 5000, 15_000, 30_000]);
const KEEP_GAMES = 30;
const MAX_REPEATS = 3;

export function isLocalCode(code) {
  return typeof code === "string" && code.startsWith(LOCAL_CODE_PREFIX);
}

function pointOf(snapshot) {
  return { game: snapshot.game, plies: sansOf(snapshot.moveList).length, over: snapshot.status === "finished" ? 1 : 0 };
}

function reached(have, point) {
  if (have.game !== point.game) return have.game > point.game;
  if (have.plies !== point.plies) return have.plies > point.plies;
  return have.over >= point.over;
}

/** One list is the start of the other. */
function sameLine(a, b) {
  return a.slice(0, b.length).every((san, index) => san === b[index]);
}

function validRecord(value) {
  return Boolean(value) && covers(value.snapshot) && Array.isArray(value.queue) && value.lines !== null && typeof value.lines === "object";
}

const noop = () => {};

export function createLocalPlay({
  api, seats, storage = null, timers = globalThis, now = Date.now,
  onSnapshot = noop, onRefused = noop, onConflict = noop, onRoom = noop, onChange = noop,
} = {}) {
  if (!api || !seats) throw new TypeError("createLocalPlay needs the api and the seat store");
  const records = new Map(); // code -> { snapshot, queue, lines, serverGame, serverVersion, room, savedAt }
  const runs = new Map(); // code -> { sending, timer, tries, unreachable }; never stored

  // --- storage --------------------------------------------------------------------

  function save(code) {
    const record = records.get(code);
    record.savedAt = now();
    try {
      storage?.setItem(GAME_KEY_PREFIX + code, JSON.stringify(record));
    } catch (error) {
      console.error("JustChess: the pass-along game could not be kept on this device", error && error.name);
    }
  }

  function forget(code) {
    const run = runs.get(code);
    if (run && run.timer) timers.clearTimeout(run.timer);
    runs.delete(code);
    records.delete(code);
    try {
      storage?.removeItem(GAME_KEY_PREFIX + code);
    } catch {
      /* nothing kept */
    }
  }

  function load() {
    if (!storage) return;
    try {
      const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key) => key?.startsWith(GAME_KEY_PREFIX));
      for (const key of keys) {
        const code = key.slice(GAME_KEY_PREFIX.length);
        let value = null;
        try {
          value = JSON.parse(storage.getItem(key));
        } catch {
          /* malformed: removed below */
        }
        if (validRecord(value) && (isLocalCode(code) || seats.get(code))) records.set(code, value);
        else storage.removeItem(key);
      }
    } catch (error) {
      console.error("JustChess: the kept pass-along games could not be read", error && error.name);
    }
    const settled = [...records].filter(([code]) => !hasUnsent(code)).sort((a, b) => b[1].savedAt - a[1].savedAt);
    settled.slice(KEEP_GAMES).forEach(([code]) => forget(code));
  }

  function runOf(code) {
    if (!runs.has(code)) runs.set(code, { sending: null, timer: null, tries: 0, unreachable: false });
    return runs.get(code);
  }

  function hasUnsent(code) {
    const record = records.get(code);
    return Boolean(record) && (record.queue.length > 0 || isLocalCode(code));
  }

  // --- the server's side ------------------------------------------------------------

  function settle(code, snapshot) {
    if (!covers(snapshot)) return forget(code);
    records.set(code, { snapshot, queue: [], lines: {}, serverGame: snapshot.game, serverVersion: snapshot.version, room: null, savedAt: 0 });
    return save(code);
  }

  /** Compare the server's snapshot with a game that has unsent actions: "behind" | "done" | "conflict". */
  function reconcile(code, snapshot) {
    const record = records.get(code);
    if (!covers(snapshot)) return "conflict";
    const line = record.lines[snapshot.game];
    if (!line) return snapshot.game < record.snapshot.game ? "behind" : "conflict"; // an old message, or a game this device never had
    const theirs = sansOf(snapshot.moveList);
    if (!sameLine(theirs, line)) return "conflict";
    const have = pointOf(snapshot);
    while (record.queue.length && reached(have, record.queue[0].point)) record.queue.shift();
    if (!record.queue.length) return "done";
    if (have.over && record.queue[0].type !== "again") return "conflict"; // ended elsewhere, played on here
    if (snapshot.game > record.serverGame || snapshot.version > record.serverVersion) { // never back to a late message's
      record.serverGame = snapshot.game;
      record.serverVersion = snapshot.version;
    }
    save(code);
    return "behind";
  }

  function take(snapshot) {
    const code = snapshot && snapshot.code;
    const record = records.get(code);
    if (!record || !record.queue.length) {
      const older = record && covers(snapshot) && (snapshot.game < record.snapshot.game
        || (snapshot.game === record.snapshot.game && snapshot.version < record.snapshot.version));
      if (!older && (record || covers(snapshot))) settle(code, snapshot);
      return snapshot;
    }
    const outcome = reconcile(code, snapshot);
    if (outcome === "behind") return null;
    settle(code, snapshot);
    runOf(code).unreachable = false;
    if (outcome === "conflict") onConflict(code);
    return snapshot;
  }

  // --- this device's side -------------------------------------------------------------

  function act(code, type, next, extra = {}) {
    const record = records.get(code);
    const before = record.snapshot;
    record.lines[before.game] ??= sansOf(before.moveList);
    record.lines[next.game] = sansOf(next.moveList);
    record.queue.push({ type, point: pointOf(next), ...extra });
    record.snapshot = next;
    save(code);
    flush(code);
    return next;
  }

  function kept(code) {
    const record = records.get(code);
    if (!record) throw new TypeError("this game is not kept on the device");
    return record.snapshot;
  }

  // --- sending -------------------------------------------------------------------------

  /** An answer, or a network failure after ANSWER_TIMEOUT_MS (a connection that is there but dead). */
  async function answered(request) {
    let timer = null;
    const late = new Promise((resolve) => {
      timer = timers.setTimeout(() => resolve({ ok: false, status: 0, timedOut: true }), ANSWER_TIMEOUT_MS);
    });
    try {
      return await Promise.race([request, late]);
    } finally {
      timers.clearTimeout(timer);
    }
  }

  function sendItem(code, token, record) {
    const [item] = record.queue;
    if (item.type === "move") return api.move(code, token, item.uci, record.serverVersion);
    return item.type === "claim" ? api.claimDraw(code, token) : api.rematch(code, token);
  }

  const temporary = (answer) => answer.status === 0 || answer.status === 429 || answer.status >= 500;

  /** A game started without internet gets its room: create, pass-along, the colour it was started with. */
  async function giveRoom(code) {
    const record = records.get(code);
    if (!record.room) {
      const created = await answered(api.createRoom());
      if (!created.ok) return null;
      record.room = { code: created.data.code, token: created.data.token };
      save(code);
      seats.set(record.room.code, { token: record.room.token, slot: "A" });
    }
    const { room } = record;
    let answer = await answered(api.setMode(room.code, room.token, "pass_along"));
    if (answer.ok && answer.data.colour !== "white") answer = await answered(api.switchSide(room.code, room.token, "white"));
    if (!answer.ok) {
      if (!temporary(answer)) record.room = null; // that room is gone: the next try makes another
      return null;
    }
    records.set(room.code, { ...record, snapshot: { ...record.snapshot, code: room.code }, serverGame: answer.data.game, serverVersion: answer.data.version, room: null });
    forget(code);
    save(room.code);
    onRoom(code, room.code, room.token);
    if (!record.queue.length) onSnapshot(room.code, take(answer.data));
    return room.code;
  }

  /** Send the queue in order. Resolves true when it is empty, false to try again later, null when that is no use. */
  async function send(startCode) {
    let code = startCode;
    if (isLocalCode(code)) {
      code = await giveRoom(code);
      if (!code) return false;
      return flush(code);
    }
    let repeats = 0;
    while (records.get(code)?.queue.length) {
      const record = records.get(code);
      const seat = seats.get(code);
      if (!seat) return null;
      const [item] = record.queue;
      const answer = await answered(sendItem(code, seat.token, record));
      if (records.get(code) !== record) continue; // a broadcast settled it, or it was forgotten
      let snapshot = answer.ok ? answer.data : answer.snapshot;
      if (!snapshot) {
        if (temporary(answer)) return false;
        if (answer.status === 403 || answer.status === 404) {
          forget(code);
          onRefused(code, answer);
          return null;
        }
        repeats = MAX_REPEATS; // refused for another reason: ask what the server has
      }
      repeats += 1;
      if (repeats > MAX_REPEATS) {
        const read = await answered(api.state(code, seat.token));
        if (!read.ok) return false;
        if (records.get(code) !== record) continue;
        snapshot = read.data;
      }
      const shown = take(snapshot);
      if (shown) {
        onSnapshot(code, shown);
        return true;
      }
      if (record.queue[0] !== item) repeats = 0;
      else if (repeats > MAX_REPEATS) { // the server keeps refusing this action: its game stands
        settle(code, snapshot);
        onConflict(code);
        onSnapshot(code, snapshot);
        return true;
      }
    }
    return true;
  }

  function flush(code) {
    if (!hasUnsent(code)) return Promise.resolve(true);
    const run = runOf(code);
    if (run.sending) return run.sending;
    if (run.timer) timers.clearTimeout(run.timer);
    run.timer = null;
    run.sending = send(code).catch((error) => {
      console.error("JustChess: the pass-along game could not be sent", error);
      return false;
    }).then((done) => {
      run.sending = null;
      if (runs.get(code) !== run) return done === true; // the game got its room, or was forgotten
      run.unreachable = done === false;
      if (done === false) {
        run.timer = timers.setTimeout(() => flush(code), RETRY_MS[Math.min(run.tries, RETRY_MS.length - 1)]);
        run.tries += 1;
      } else run.tries = 0;
      onChange(code);
      return done === true;
    });
    return run.sending;
  }

  load();

  return {
    take,
    flush,
    forget,
    play: (code, uci) => act(code, "move", afterMove(kept(code), uci), { uci }),
    claimDraw: (code) => act(code, "claim", afterClaim(kept(code))),
    playAgain: (code) => act(code, "again", afterPlayAgain(kept(code))),
    start() {
      const code = LOCAL_CODE_PREFIX + now().toString(36).toUpperCase();
      const snapshot = startSnapshot(code);
      records.set(code, { snapshot, queue: [], lines: { 1: [] }, serverGame: 1, serverVersion: 0, room: null, savedAt: 0 });
      save(code);
      runOf(code).unreachable = true;
      flush(code);
      return snapshot;
    },
    get: (code) => records.get(code)?.snapshot ?? null,
    unsent: () => [...records].filter(([code]) => hasUnsent(code)).sort((a, b) => b[1].savedAt - a[1].savedAt)
      .map(([code, record]) => ({ code, snapshot: record.snapshot })),
    isWaiting: (code) => hasUnsent(code) && runOf(code).unreachable,
    wake() {
      for (const code of [...records.keys()]) {
        if (hasUnsent(code)) {
          runOf(code).tries = 0;
          flush(code);
        }
      }
    },
  };
}
