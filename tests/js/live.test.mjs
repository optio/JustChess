// Tests for the live connection static/js/live.js (BR3.1, BR3.2, BR1.7).
import { test } from "node:test";
import assert from "node:assert/strict";

import { BACKOFF, PING_INTERVAL, backoffDelay, createLive, socketUrl } from "../../static/js/live.js";

const TOKEN = "seat-token-abcdefghijklmnop";

/** A WebSocket fake: tests open, message and close it by hand. */
function socketFactory() {
  const sockets = [];
  class FakeSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this.closedWith = null;
      sockets.push(this);
    }
    send(text) {
      this.sent.push(JSON.parse(text));
    }
    close(code) {
      this.closedWith = code;
      this.readyState = 3;
    }
    // test helpers
    open() {
      this.readyState = 1;
      this.onopen?.();
    }
    receive(message) {
      this.onmessage?.({ data: JSON.stringify(message) });
    }
    drop(code = 1006) {
      this.readyState = 3;
      this.onclose?.({ code });
    }
  }
  return { FakeSocket, sockets };
}

/** Fake timers: nothing runs until the test calls run(). */
function fakeTimers() {
  const timeouts = new Map();
  const intervals = new Map();
  let next = 1;
  return {
    timeouts,
    intervals,
    setTimeout: (fn, ms) => (timeouts.set(next, { fn, ms }), next++),
    clearTimeout: (id) => timeouts.delete(id),
    setInterval: (fn, ms) => (intervals.set(next, { fn, ms }), next++),
    clearInterval: (id) => intervals.delete(id),
    runTimeouts() {
      const due = [...timeouts.entries()];
      timeouts.clear();
      due.forEach(([, t]) => t.fn());
      return due.map(([, t]) => t.ms);
    },
    tickIntervals() {
      [...intervals.values()].forEach((t) => t.fn());
    },
  };
}

function fakeVisibility(initial = true) {
  let visible = initial;
  let listener = null;
  return {
    isVisible: () => visible,
    subscribe(fn) {
      listener = fn;
      return () => {
        listener = null;
      };
    },
    set(value) {
      visible = value;
      listener?.(value);
    },
    get subscribed() {
      return listener !== null;
    },
  };
}

function setup(options = {}) {
  const { FakeSocket, sockets } = socketFactory();
  const timers = fakeTimers();
  const visibility = fakeVisibility(options.visible ?? true);
  const events = [];
  const clock = { at: 0 };
  let used = null;
  const activity = { subscribe: (fn) => { used = fn; return () => { used = null; }; } };
  const live = createLive({
    activity,
    hiddenPauseMs: options.hiddenPauseMs,
    idlePauseMs: options.idlePauseMs,
    now: () => clock.at,
    onReturn: () => events.push(["return"]),
    url: "ws://localhost/ws/ABC123",
    token: options.token ?? null,
    WebSocketImpl: FakeSocket,
    timers,
    visibility,
    onState: (s) => events.push(["state", s.game, s.version]),
    onSeatMoved: () => events.push(["seatMoved"]),
    onConnection: (value) => events.push(["connection", value]),
    onNotFound: () => events.push(["notFound"]),
  });
  return { live, sockets, timers, visibility, events, clock, use: () => used?.() };
}

const state = (game, version, extra = {}) => ({ type: "state", code: "ABC123", game, version, ...extra });

test("the backoff schedule is 1, 2, 4 and 8 s, then 10 s forever, and drives the retries", () => {
  assert.deepEqual(BACKOFF, [1000, 2000, 4000, 8000]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 50].map(backoffDelay), [1000, 2000, 4000, 8000, 10000, 10000, 10000]);
  assert.throws(() => backoffDelay(-1), RangeError);

  const { sockets, timers, events } = setup({ token: TOKEN });
  sockets[0].open();
  sockets[0].receive(state(1, 1));
  sockets[0].drop();
  assert.deepEqual(events.at(-1), ["connection", "reconnecting"]);
  const delays = [];
  for (let i = 0; i < 6; i += 1) {
    delays.push(...timers.runTimeouts());
    sockets.at(-1).drop(); // every retry fails at once
  }
  assert.deepEqual(delays, [1000, 2000, 4000, 8000, 10000, 10000]);
  assert.equal(events.filter((e) => e[1] === "reconnecting").length, 1, "reconnecting is reported once, not per retry");

  timers.runTimeouts();
  sockets.at(-1).open();
  sockets.at(-1).receive(state(1, 2));
  assert.deepEqual(events.at(-2), ["connection", "open"], "a successful hello clears reconnecting");
  sockets.at(-1).drop();
  assert.deepEqual(timers.runTimeouts(), [1000], "the schedule restarts after a success");
  assert.equal(socketUrl({ protocol: "https:", host: "chess.example" }, "ABC123"), "wss://chess.example/ws/ABC123");
  assert.equal(socketUrl({ protocol: "http:", host: "localhost:8000" }, "ABC123"), "ws://localhost:8000/ws/ABC123");
});

test("hello carries the token for a seat and none for a watcher, never in the URL", () => {
  const seat = setup({ token: TOKEN });
  seat.sockets[0].open();
  assert.deepEqual(seat.sockets[0].sent[0], { type: "hello", visible: true, token: TOKEN });
  assert.doesNotMatch(seat.sockets[0].url, new RegExp(TOKEN));

  const watcher = setup({ token: null, visible: false });
  watcher.sockets[0].open();
  assert.deepEqual(watcher.sockets[0].sent[0], { type: "hello", visible: false });

  seat.live.setToken("new-token-abcdefghijklmnop");
  assert.equal(seat.sockets[0].closedWith, 1000, "a new token reconnects");
  seat.sockets[1].open();
  assert.equal(seat.sockets[1].sent[0].token, "new-token-abcdefghijklmnop");
  seat.sockets[0].drop(1000);
  assert.equal(seat.events.some((e) => e[1] === "reconnecting"), false, "closing the replaced socket is not a reconnect");
});

test("pings go out every 5 s while open and stop when the socket closes", () => {
  const { sockets, timers } = setup({ token: TOKEN });
  sockets[0].open();
  assert.deepEqual([...timers.intervals.values()].map((t) => t.ms), [PING_INTERVAL]);
  timers.tickIntervals();
  timers.tickIntervals();
  assert.deepEqual(sockets[0].sent.slice(1), [{ type: "ping" }, { type: "ping" }]);
  sockets[0].drop();
  assert.equal(timers.intervals.size, 0, "no ping timer after a close");
});

test("visibility changes are reported on the open socket; close() stops everything", () => {
  const { live, sockets, visibility, timers, events } = setup({ token: TOKEN });
  visibility.set(false); // not open yet: nothing to send, nothing thrown
  sockets[0].open();
  visibility.set(true);
  visibility.set(false);
  assert.deepEqual(sockets[0].sent.slice(1), [{ type: "visibility", visible: true }, { type: "visibility", visible: false }]);
  live.close();
  assert.equal(sockets[0].closedWith, 1000);
  assert.equal(visibility.subscribed, false);
  sockets[0].drop(1000);
  assert.equal(timers.timeouts.size, 0, "no retry after our own close");
  assert.equal(events.some((e) => e[1] === "reconnecting"), false);
});

test("seat-moved forgets the token and tells the screen; close code 1008 means not found, with no retry", () => {
  const { live, sockets, timers, events } = setup({ token: TOKEN });
  sockets[0].open();
  sockets[0].receive({ type: "seat-moved" });
  assert.deepEqual(events.at(-1), ["seatMoved"]);
  assert.equal(live.token, null);
  sockets[0].drop();
  timers.runTimeouts();
  sockets[1].open();
  assert.deepEqual(sockets[1].sent[0], { type: "hello", visible: true }, "the reconnect is a watcher hello");

  const gone = setup({ token: TOKEN });
  gone.sockets[0].open();
  gone.sockets[0].drop(1008);
  assert.deepEqual(gone.events, [["notFound"]]);
  assert.equal(gone.timers.timeouts.size, 0);
});

test("older snapshots are ignored, equal and newer ones pass, and a new game beats any version", () => {
  const { sockets, events } = setup({ token: TOKEN });
  sockets[0].open();
  sockets[0].receive(state(1, 5));
  sockets[0].receive(state(1, 4));
  sockets[0].receive(state(1, 5, { seats: {} }));
  sockets[0].receive(state(1, 6));
  sockets[0].receive(state(2, 0));
  sockets[0].receive(state(1, 9));
  sockets[0].receive({ type: "pong" });
  const original = console.error;
  console.error = () => {};
  try {
    sockets[0].onmessage({ data: "{broken" }); // not JSON: ignored, not thrown
  } finally {
    console.error = original;
  }
  assert.deepEqual(events.filter((e) => e[0] === "state"), [["state", 1, 5], ["state", 1, 5], ["state", 1, 6], ["state", 2, 0]]);
});

// --- resting (2026-12-27): an unused page lets the database sleep ----------------------

const PAUSES = { token: TOKEN, hiddenPauseMs: 60_000, idlePauseMs: 300_000 };

function opened(options) {
  const all = setup({ ...PAUSES, ...options });
  all.sockets[0].open();
  all.sockets[0].receive(state(1, 1));
  return all;
}

/** Run the one timer set for `ms`, with the clock moved on by as much. */
function elapse({ timers, clock }, ms) {
  const found = [...timers.timeouts.entries()].find(([, timer]) => timer.ms === ms);
  assert.ok(found, `a timer of ${ms} ms, not ${[...timers.timeouts.values()].map((t) => t.ms)}`);
  timers.timeouts.delete(found[0]);
  clock.at += ms;
  found[1].fn();
}

test("a page in the background for a minute disconnects, and connects again when it is shown", () => {
  const page = opened();
  page.visibility.set(false);
  elapse(page, 60_000);
  assert.deepEqual(page.events.at(-1), ["connection", "paused"]);
  assert.equal(page.sockets[0].closedWith, 1000);
  assert.equal(page.timers.intervals.size, 0, "no pings");
  assert.equal(page.timers.timeouts.size, 0, "and no retries");
  page.visibility.set(true);
  assert.equal(page.sockets.length, 2);
  assert.deepEqual(page.events.slice(-2), [["connection", "reconnecting"], ["return"]]);
  page.sockets[1].open();
  page.sockets[1].receive(state(1, 2));
  assert.deepEqual(page.events.slice(-2), [["connection", "open"], ["state", 1, 2]]);
});

test("a short look at something else changes nothing", () => {
  const page = opened();
  page.visibility.set(false);
  page.clock.at += 5_000;
  page.visibility.set(true);
  assert.equal(page.sockets.length, 1);
  assert.equal(page.events.filter(([kind, value]) => value === "paused" || kind === "return").length, 0);
  assert.equal([...page.timers.timeouts.values()].filter((t) => t.ms === 60_000).length, 0, "the background timer is off");
});

test("a phone that froze the hidden page, timers included, starts a new socket on return", () => {
  const page = opened();
  page.visibility.set(false);
  page.clock.at += 600_000; // no timer ran
  page.visibility.set(true);
  assert.equal(page.sockets.length, 2);
  assert.ok(page.events.some(([kind]) => kind === "return"));
});

test("a page nobody uses rests after five minutes; use and new moves put that off", () => {
  const page = opened();
  page.clock.at = 100_000;
  page.use();
  page.clock.at = 0;
  elapse(page, 300_000); // used at 100 s: 100 s to go
  assert.equal(page.sockets[0].closedWith, null);
  page.clock.at = 350_000;
  page.sockets[0].receive(state(1, 2)); // a move at 350 s
  page.clock.at = 300_000;
  elapse(page, 100_000); // at 400 s: 250 s to go
  assert.equal(page.sockets[0].closedWith, null);
  page.clock.at = 380_000;
  page.sockets[0].receive(state(1, 3, { seats: {} }));
  page.sockets[0].receive(state(1, 3, { seats: { B: "away" } })); // only presence: not a move
  page.clock.at = 400_000;
  elapse(page, 250_000);
  elapse(page, 30_000);
  assert.deepEqual(page.events.at(-1), ["connection", "paused"]);
  page.use();
  assert.equal(page.sockets.length, 2, "a tap connects again");
});

test("a page opened in the background rests too, 0 switches resting off, and close ends every timer", () => {
  const hidden = opened({ visible: false });
  elapse(hidden, 60_000);
  assert.deepEqual(hidden.events.at(-1), ["connection", "paused"]);
  hidden.use();
  assert.equal(hidden.sockets.length, 1, "no use while hidden");
  hidden.live.wake(); // a push message
  assert.equal(hidden.sockets.length, 2);

  const never = opened({ hiddenPauseMs: 0, idlePauseMs: 0 });
  never.visibility.set(false);
  assert.equal(never.timers.timeouts.size, 0);

  const closed = opened();
  closed.visibility.set(false);
  closed.live.close();
  assert.equal(closed.timers.timeouts.size, 0);
  closed.live.wake();
  assert.equal(closed.sockets.length, 1);
});

test("waking skips the wait before a retry", () => {
  const page = opened();
  page.sockets[0].drop();
  page.live.wake();
  assert.equal(page.sockets.length, 2);
  assert.equal([...page.timers.timeouts.values()].filter((t) => t.ms === 1000).length, 0);
});
