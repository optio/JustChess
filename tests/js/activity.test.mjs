// Whether somebody uses the page (static/js/activity.js, 2026-12-27).
import { test } from "node:test";
import assert from "node:assert/strict";

import { createActivity } from "../../static/js/activity.js";

test("a touch, a key and a moving mouse are uses; a mouse that lies still is not", () => {
  const listeners = {};
  let at = 0;
  let uses = 0;
  const activity = createActivity({ win: { addEventListener: (type, fn) => { listeners[type] = fn; } }, now: () => at });
  const stop = activity.subscribe(() => { uses += 1; });
  at = 1000;
  assert.equal(activity.idleFor(), 1000);
  listeners.pointermove({ type: "pointermove", screenX: 5, screenY: 5 });
  assert.equal(activity.idleFor(), 0);
  at = 3000;
  listeners.pointermove({ type: "pointermove", screenX: 5, screenY: 5 });
  assert.equal(activity.idleFor(), 2000);
  listeners.keydown({ type: "keydown" });
  assert.equal(uses, 2);
  stop();
  listeners.touchstart({ type: "touchstart" });
  assert.equal(uses, 2);
  assert.equal(activity.idleFor(), 0);
});
