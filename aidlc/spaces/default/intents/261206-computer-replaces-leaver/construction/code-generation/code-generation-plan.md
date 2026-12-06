# Code Generation Plan: The computer takes over from a player who left

## Summary

- Builds: "Play the computer instead" next to "Claim win (opponent left)": the computer takes the absent player's seat (moving the remaining player to seat A when needed), the game stops counting, anyone with the link takes the side back, and the friend who left is told in "Your games" and on return
- Touches: justchess/rooms.py, justchess/db.py (runtime table), justchess/api.py, justchess/live.py, justchess/summaries.py, justchess/players.py, justchess/games.py (snapshot field), static/js/api.js, static/js/view-model.js, static/js/screens/game.js, static/js/app.js, static/js/room-flow.js, static/js/your-games.js, static/js/pass-along.js
- Tests: about 14 requirement-driven tests: Python core tests (rooms and API on SQLite), one PostgreSQL round trip, node tests for the view model, Your games and the room flow

## Context

Zero-Unit express work; inputs are `inception/requirements-analysis/requirements.md` (FR1-FR6, NFR1-NFR6) and the code knowledge base (`aidlc/spaces/default/codekb/JustChess/`). Brownfield: every file is changed in place. Branch `feature/computer-replaces-left-opponent`.

### Design decisions

- **D1 Reuse the stand-in.** After the switch the room is a normal computer stand-in room: `mode = computer`, `computer_level = level`, the computer in seat B, a `room_stand_ins` row. Hint, takeback, resign, switching colours, computer moves, "Wait for a friend" and "a joiner takes the computer's seat" then all work as they do today (FR2.1, FR4.1, FR5.1, FR5.2).
- **D2 New runtime table `room_replacements`** (additive, `SCHEMA_VERSION` stays 5, NFR5): `room_code TEXT PRIMARY KEY REFERENCES rooms(code) ON DELETE CASCADE, game_id INTEGER NOT NULL, player_id TEXT, token_hash TEXT, replaced_at DOUBLE PRECISION NOT NULL`. It remembers the game that stopped counting and who was replaced (their old seat-token hash and player id), for FR3.2 and FR6. It is upserted on each switch and removed with the room.
- **D3 Seat swap.** If the absent player held seat A, the remaining player moves to seat A in the same transaction (NFR1):
  - seat B becomes the computer (token hash, player id and continue token cleared, `is_computer = 1`) before seat A takes the remaining player's token hash, player id and last-seen time (unique token hash);
  - `rooms.wins_a` and `wins_b` swap;
  - `white_slot` flips for every game of the room, so past games keep their colours from each person's view;
  - the rematch request is cleared;
  - the absent player's rows in `push_subscriptions`, `alert_records`, `notification_outbox`, `notification_deliveries` and `live_presence` are deleted, and the remaining player's rows move from B to A.
  If the absent player held seat B, only seat B becomes the computer and B's notification and presence rows are deleted.
- **D4 Live sockets follow a seat move.** `LiveHub.broadcast_local` re-identifies each seated socket by its token. A socket whose token now holds the other slot is rebound to it (presence row updated); a socket whose token holds no seat still gets `seat-moved` as before (FR2.3).
- **D5 Counting.** The switch sets the current game `counted = 0`. The join route skips `games.mark_counted` when `room_replacements.game_id` is the current game (FR3.1, FR3.2). The next game counts normally once two people play it.
- **D6 Recognising the friend who left.** `rooms.replaced_match(conn, code, token)` is true when the token's hash equals the stored hash, or the token is a session of the stored player, while the current game is the replaced game and seat B is the computer or empty. It is used by:
  - summaries: `found: true` with `computerPlaysForYou: true` instead of `found: false`, so their device keeps the game in "Your games" (FR6.1);
  - `players.profile`: the room is listed for the player on every device (FR6.1);
  - the join route: when the friend who left takes the side back, the answer carries `welcomeBack: true` and the new seat is attached to their player (FR4.2, FR6.2).
- **D7 Client.**
  - `claimsOf` adds `computerInstead` (same condition as the claim-win button, FR1.1, FR5.3).
  - game.js shows "Play the computer instead" beside the claim button, reuses the level dialog and calls `api.replaceOpponent(code, token, level)` (FR1.3).
  - The snapshot field `replaced` makes the stand-in's "Wait for a friend instead" read "Stop the computer" (FR5.2).
  - app.js updates the stored seat and the notification seat when a snapshot shows the device now holds a different slot (FR2.3).
  - room-flow turns `welcomeBack` into a notice: "The computer played for you while you were away. You're back in the game." (FR6.2).
  - your-games.js labels a `computerPlaysForYou` summary "The computer is playing for you · CODE" with the pill "Take your seat".

## Steps

- [x] **Step 1: Project structure and configuration.** Confirm the branch and that no configuration change is needed (no new dependency, no new setting: the 24-hour threshold stays `rooms.claim_win_away_hours`). Traces: NFR5.
- [x] **Step 2: Verify the test runners.** Run `uv run --frozen pytest -q -p no:warnings tests/core/test_stand_in.py` and `node --test tests/js/view-model.test.mjs` on the unchanged tree to record the baseline and the exact commands (see unit-test-instructions.md).
- [x] **Step 3: Data model, implement.** Add `room_replacements` to `RUNTIME_SCHEMA` in justchess/db.py (D2), with a docstring note. Traces: NFR5, FR3.2, FR6.1.
- [x] **Step 4: Data model, test.** In tests/core/test_db.py (or the new test file below), assert the table is created on SQLite and `SCHEMA_VERSION == 5`. Run it. Traces: NFR5.
- [x] **Step 5: Business logic and data access, implement (rooms.py).**
  - `replace_left_opponent(conn, code, seat, level, opponent_abandoned, now) -> Replacement(swapped: bool, replaced_slot, old_token_hash)`.
  - It refuses with 400 for an unknown level, and with 409 when the room is not online with two people, a seat is the computer, the game is not playing, or the opponent is not abandoned.
  - It then applies D3, turns the room into a stand-in at `level` (D1), sets the game uncounted, bumps the version and upserts `room_replacements` (D2).
  - Also add `replaced_match(conn, code, token)` and `replacement_view(conn, code)` (D6), and a module-docstring section. Traces: FR1.2, FR1.4, FR2.1, FR2.2, FR3.1, NFR1, NFR4.
- [x] **Step 6: Business logic and data access, test.** New tests/core/test_replace_left.py, rooms level:
  - (a) seat A replaces an abandoned seat B: computer in B, stand-in, level stored, game uncounted, position unchanged;
  - (b) seat B replaces an abandoned seat A: the remaining token now authorizes seat A, scores swapped, colours kept, computer in B, the old seat-A token matches no seat;
  - (c) refused with 409 when the opponent is only away, or the game is finished, and nothing changes;
  - (d) a joiner takes the computer seat and the game stays uncounted after the API join (see Step 8).
  Run it. Traces: FR1.2, FR1.4, FR2.1, FR2.2, FR3.1, NFR1.
- [x] **Step 7: API and live, implement.**
  - justchess/api.py:
    - `POST /api/rooms/{code}/replace-opponent` with body `{token, level}`, which authorizes the seat, computes the opponent's presence like `/claim-win`, and refuses with 503 inside the transaction when the engine is unavailable so the switch rolls back (NFR2). It answers the caller's new-slot snapshot and broadcasts.
    - The join route skips `mark_counted` for a replaced game (D5), adds `welcomeBack` and attaches the replaced player (D6).
  - Snapshot: add `replaced` (`RoomView`/`games.py` snapshot).
  - justchess/live.py: re-identify sockets on broadcast (D4).
  - justchess/summaries.py: the `computerPlaysForYou` summary (D6).
  - justchess/players.py: profile lists replaced rooms.
  - No token is logged (NFR4).
  Traces: FR1.4, FR2.3, FR2.4, FR3.2, FR4.1, FR4.2, FR4.3, FR6.1, FR6.3, NFR2, NFR4.
- [x] **Step 8: API and live, test.** In tests/core/test_replace_left.py with TestClient:
  - (e) the route switches and answers seat A's snapshot with `mode: computer`, `standIn: true` and `replaced: true`;
  - (f) 503 when the engine is unavailable leaves the room online;
  - (g) 403 without a seat token;
  - (h) the friend who left joins with the old token: they get seat B, `welcomeBack: true` and the game stays uncounted;
  - (i) summaries for the old token answer `computerPlaysForYou`, and `found: false` once someone took the seat;
  - (j) live: a socket bound to seat B is rebound to A after a swap and gets no `seat-moved` (tests/core/test_live.py style);
  - (k) no push is enqueued for the switch.
  Add a PostgreSQL round trip of the swap to tests/test_postgres.py (NFR1). Run them. Traces: as Step 7, NFR1.
- [x] **Step 9: Frontend, implement.**
  - static/js/api.js `replaceOpponent`.
  - view-model.js `claimsOf.computerInstead` and the "Stop the computer" label when `snapshot.replaced`.
  - screens/game.js: the button (`data-testid="computer-instead"`) beside claim win, reusing the level dialog, with real button and live-region announcement (NFR6).
  - app.js: the `onReplaceLeftOpponent` dep and the stored-slot update on snapshot (D7).
  - room-flow.js `welcomeBack` notice; your-games.js label and pill; pass-along.js label hook if the stand-in controls live there.
  Traces: FR1.1, FR1.3, FR1.5, FR2.3, FR5.2, FR5.3, FR6.1, FR6.2, NFR6.
- [x] **Step 10: Frontend, test.** In tests/js:
  - view-model.test.mjs: `computerInstead` true only when the claim-win button shows, false after the switch;
  - your-games.test.mjs: the `computerPlaysForYou` row;
  - room-flow.test.mjs: `welcomeBack` gives the notice;
  - a test for the "Stop the computer" label.
  Run `node --test tests/js/`. Traces: FR1.1, FR1.5, FR5.2, FR5.3, FR6.1, FR6.2.
- [x] **Step 11: Environment and build configuration.** None needed (no new env var, Vercel config unchanged). Confirm the full suite still passes: `uv run --frozen pytest -q -p no:warnings` with `DATABASE_URL=` empty, and `node --test tests/js/`. Traces: NFR5.
- [x] **Step 12: Documentation and traceability.** Module docstrings (rooms.py, live.py, summaries.py), README section on games where the opponent left (if README lists game features), and code-summary.md and traceability.json in this record. Traces: all.

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "org",
  "ordering": "implement each applicable testable layer, then write and run that layer's tests.",
  "scope": "express",
  "test_strategy": "minimal",
  "project_type": "brownfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra`, `classic` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    }
  ],
  "obligations": {
    "strategy": "minimal",
    "strategy_volume": [
      "One verifiable test per requirement at the narrowest effective level.",
      "At least one happy-path unit test per component.",
      "Unit tests are the default; a bugfix/security scope floor may require an integration or E2E regression when that is the narrowest level that reproduces the defect."
    ],
    "scope_floor": [
      "Keep the existing test suite green.",
      "This scope adds no extra new-test floor beyond the selected test strategy."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Verify the existing test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Verify the existing test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:c8f84e35190e007d9863fad236154d0269ab9bf633fc2a3ff106ed965ba4a9b9",
  "contract_sha256": "sha256:bb76c1b22f8307be6e5780d50cabab891684449d5b164bd0e825e9e4e5c61e5b"
}
```

## Requirement to step map

| Requirement | Steps |
|-------------|-------|
| FR1.1, FR1.3, FR1.5 | 9, 10 |
| FR1.2, FR1.4 | 5, 6, 7, 8 |
| FR2.1, FR2.2 | 5, 6 |
| FR2.3, FR2.4 | 7, 8, 9 |
| FR3.1 | 5, 6 |
| FR3.2 | 3, 7, 8 |
| FR4.1, FR4.2, FR4.3 | 7, 8 |
| FR5.1 | 5 (D1: unchanged stand-in tools) |
| FR5.2, FR5.3 | 9, 10 |
| FR6.1, FR6.2 | 7, 8, 9, 10 |
| FR6.3 | 8 |
| NFR1 | 5, 6, 8 |
| NFR2 | 7, 8 |
| NFR3 | Build and Test (timing on the local stack) |
| NFR4 | 5, 7, 8 |
| NFR5 | 1, 3, 4, 11 |
| NFR6 | 9 |
