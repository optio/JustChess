# Test Results: The computer takes over from a player who left

Run on 2026-12-06 on branch `feature/computer-replaces-left-opponent` (uncommitted working tree), Linux on Raspberry Pi 5, Python 3.14, Node 24.

## Build

No compile step. `uv run --frozen` used the locked environment with no changes, and the app started inside every API test client. **Status: success.**

## Tests

| Run | Command | Result |
|---|---|---|
| This work's Python tests | `DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/core/test_replace_left.py` | 14 passed |
| This work's JavaScript tests | `node --test tests/js/view-model.test.mjs tests/js/your-games.test.mjs tests/js/room-flow.test.mjs` (inside the full run below) | passed |
| Full Python suite, no browser | `DATABASE_URL= uv run --frozen pytest -q -p no:warnings --ignore-glob='*_browser.py'` | 476 passed, 20 skipped, 0 failed |
| Full JavaScript suite | `node --test tests/js/` | 246 passed, 0 failed |
| PostgreSQL 17 (disposable docker container) | `JUSTCHESS_TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/postgres DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/test_postgres.py` | 24 passed (includes the swap and rollback scenario) |
| Browser suite (real Chromium via Playwright) | `JUSTCHESS_CHROMIUM=$(command -v chromium) DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/ -k browser` | 43 passed, 0 failed |
| NFR3 timing | `DATABASE_URL= uv run --frozen pytest -q -s -p no:warnings aidlc/spaces/default/intents/261206-computer-replaces-leaver/construction/build-and-test/test_nfr3_timing.py` | 1 passed: 30 switches, median 9.8 ms, p95 10.9 ms, max 11.7 ms |

The 20 skips in the suite without PostgreSQL are the PostgreSQL tests (no database URL set) and tests already skipped before this work. The PostgreSQL run covers them.

**Totals:** 476 Python passed + 24 PostgreSQL passed + 43 browser passed + 246 JavaScript passed + 1 timing check passed. **No failures.**

## Failure details

None.

One defect was found and fixed after the build, before this run: when a person took the computer's seat, the screen-reader line said "Your opponent joined." instead of "Your friend took over from the computer." (FR4.3). The take-over check now runs first, and a test in `tests/js/view-model.test.mjs` covers it.

## Coverage

No coverage floor applies to the express plan (Testing Contract: Minimal strategy, keep the existing suite green). No coverage tool was run.

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| TC-suite-green | code-generation-plan.md § Testing Contract (scope floor) | Existing suite stays green | 476 passed, 0 failed; JS 246/246; browser 43/43; PostgreSQL 24/24 | Commands above | build-and-test | Met |
| TC-minimal-volume | code-generation-plan.md § Testing Contract (strategy) | One test per requirement, a happy path per component | 14 Python + 1 PostgreSQL + 5 JS tests map to FR1-FR6, NFR1-NFR6 | `cross-unit-traceability.md`, `tests/core/test_replace_left.py` | build-and-test | Met |
| TC-ci | code-generation-plan.md § Testing Contract | CI execution before merge | Not an obligation of the express contract; the plan runs no CI Pipeline | — | — | N/A (the plan runs no CI Pipeline) |
| NFR1 | requirements.md § NFR1 | One transaction on SQLite and PostgreSQL 17 | Swap and rollback match on both | `tests/test_postgres.py` (24 passed), `test_replace_left.py` test_c | build-and-test | Met |
| NFR2 | requirements.md § NFR2 | 503 and the room unchanged when the engine is unavailable | 503, room stays online, nothing changed | `test_replace_left.py` test_f | build-and-test | Met |
| NFR3-switch | requirements.md § NFR3 | Switch answers within 1 s at p95 locally | p95 10.9 ms over 30 runs | `test_nfr3_timing.py` output | build-and-test | Met |
| NFR3-live | requirements.md § NFR3 | Other devices see it within the 2 s live update SLO | The switch is broadcast in the same request through the existing hub; the socket follows the seat at once | `test_replace_left.py` test_j (socket receives the update) | build-and-test | Met |
| NFR4 | requirements.md § NFR4 | Seat token required; old token stops working; no token in logs or other players' answers | 403 without a seat; old token matches no seat; only hashes stored | `test_replace_left.py` test_a, test_e_k, test_g | build-and-test | Met |
| NFR5 | requirements.md § NFR5 | No core schema change, `SCHEMA_VERSION` 5 | Additive runtime table, version 5 | `test_replace_left.py` test_room_replacements_is_an_additive_runtime_table; full suite green | build-and-test | Met |
| NFR6 | requirements.md § NFR6 | Real button with text label, keyboard reachable, live-region announcement | Real `<button>` with text in the claims row; announcement checked in Node | `tests/js/view-model.test.mjs` (Node); browser accessibility suite still green, but it does not open the new button | build-and-test | Unverified in a real browser (see note) |

**Note on NFR6 and FR1.1:** the new button and its announcement were checked in Node (`node --test`), not in a real browser. The existing browser suite (real Chromium, 43 passed) shows nothing else broke, but no browser test opens a room where the opponent left. This is said at the approval gate.
