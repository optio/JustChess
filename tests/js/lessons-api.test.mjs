// A training request cancelled while its answer is being read is a cancel, not a bad answer from the server.
import { test } from "node:test";
import assert from "node:assert/strict";

import { createEndgamesApi } from "../../static/js/training/endgame-state.js";
import { createLessonsApi } from "../../static/js/training/lessons-api.js";

for (const [name, create] of [["lessons", createLessonsApi], ["endgames", createEndgamesApi]]) {
  test(`${name}: cancelled while the answer is read`, async (context) => {
    const logged = context.mock.method(console, "error", () => {});
    const controller = new AbortController();
    const cutOff = async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    };
    const api = create(async () => ({ ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), json: cutOff }));
    const answer = await api.list({ signal: controller.signal });
    assert.deepEqual([answer.ok, answer.aborted], [false, true]);
    assert.equal(logged.mock.callCount(), 0);
  });
}
