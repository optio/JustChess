# Code Generation Plan: Saved Positions

## Summary

- Builds: saving positions from games, a Saved tab on the Training page, and games from a saved position against the computer, against a friend, or watched with the computer playing both sides
- Touches: justchess/db.py, games.py, engine.py, api.py, new justchess/saved.py; static/js/api.js, app.js, screens/game.js, view-model.js, training/hub.js, hub-tabs.js, new training/saved.js; CSS; README.md, HANDOVER.md
- Tests: about 16 new tests: pytest API tests for saving, listing, renaming, deleting, starting, reset, takeback limit, take-over and best line; node tests for the pure client logic; and real-Chromium browser tests for save → Saved tab → play, and for watch mode

## Design decisions (express: no separate design stage)

- **Storage (NFR1).** Two new tables go in `RUNTIME_SCHEMA` (created with `IF NOT EXISTS` on SQLite and PostgreSQL). `SCHEMA_VERSION` stays 5.
  - `saved_positions`: id (random url-safe token), player_id → players ON DELETE CASCADE, name, moves (space-separated UCI), fen, colour, source_game_id, opponent, created_at.
  - `room_origins`: room_code → rooms ON DELETE CASCADE, name, moves, autoplay (0/1).
- **Seeding.** A game from a saved position is a normal game whose move rows are inserted from the saved move list (`games.seed_moves`). Replay rules, repetition and the cached FEN stay correct. Every new game in the room (Play again) is seeded again from `room_origins`.
- **Reset (FR5.2, FR7.5).** Deletes the move rows after the seeded plies, restores the FEN and bumps the version. It is refused in an online friend game (FR6.2 assumption) and while a computer reply is in flight. Takeback stops at the seeded plies (FR5.4).
- **Watch (FR7).** A computer room whose seat A belongs to the viewer, with the computer's seat B as a stand-in (`room_stand_ins`), so a friend opening the share link takes seat B as in any stand-in room (FR7.4), plus `room_origins.autoplay = 1`.
  - While autoplay is on, the computer plays seat A's side too, but only when the viewer's client explicitly asks (`computer-move`). The client therefore controls pace, pause and step (FR7.1), and nothing auto-plays in the background.
  - "Take over White/Black" turns autoplay off and, when needed, swaps the colours of the seats (as the existing takeover "switch" does) before play continues as a computer game (FR7.3).
  - When a friend takes seat B, the room turns online and autoplay ends.
- **Best line (FR7.2).** The engine can also return its principal variation (`Ticket.line()`, filled only for requests that ask for it). A new route returns up to 5 moves in SAN at hint strength, with the hint's busy rules (NFR3).
- **Ownership (FR2.2, NFR2).** Every position route needs `X-Player-Token` (`players.authenticate`). A position of another player answers 404 "No such saved position", revealing nothing. Routes are rate-limited with the player limiter.

## Steps

- [x] **Step 1. Project structure.** No new packages; new module `justchess/saved.py` and client module `static/js/training/saved.js`. (all FRs)
- [x] **Step 2. Test runner.** Verify `uv run --frozen pytest -q -p no:warnings tests/core/test_saved_positions_api.py` and `node --test tests/js/saved.test.mjs` run (record in unit-test-instructions.md).
- [x] **Step 3. Data model, implement.** Add `saved_positions` and `room_origins` to `RUNTIME_SCHEMA` in justchess/db.py, with index `saved_positions_player(player_id, created_at)`. Check that `_prepare_runtime` creates them on both backends. (NFR1, FR2.1)
- [x] **Step 4. Data model, tests.** In tests/core/test_saved_positions_api.py: the tables exist on a fresh database and on an existing schema-5 database without losing rows. (NFR1)
- [x] **Step 5. Data access and business logic, implement.**
  - **justchess/games.py:** `seed_moves(conn, game, ucis, now)` replays the moves legally, inserts the move rows with SAN and captures, and updates the FEN; `reset_to(conn, game, plies, now)`; and `takeback(..., floor=0)` refuses to go below the floor.
  - **justchess/saved.py:**
    - `save` checks the seat and the playing game, applies the per-game limit of 20 (FR1.4), and builds the automatic name and opponent (FR1.2, FR3.2).
    - `list_for`, `rename` (1 to 60 characters, nickname character rules; FR3.3), `delete` (FR3.4), `get`.
    - `start(kind, level, colour)` creates a computer, friend or watch room and seeds it (FR4.1, FR5.1, FR6.1, FR7.1).
    - `origin_of(conn, code)`, `seed_rematch`, `reset_room` (FR5.2, FR7.5), `take_over_side` (FR7.3), `autoplay_slots`.
- [x] **Step 6. Data access and business logic, tests.** Saving and the automatic name; the 21st save from one game is refused while another game still works; rename validation; delete; a seeded game replays to the saved FEN; reset; the takeback floor. (FR1.2, FR1.4, FR3.2-FR3.4, FR5.2, FR5.4)
- [x] **Step 7. Engine, implement.** justchess/engine.py: an optional `line=True` on `submit`; `_search` asks for `INFO_PV` only then; `Ticket.line()`. (FR7.2)
- [x] **Step 8. API, implement.** justchess/api.py:
  - `POST /api/positions` (save), `GET /api/positions` (list, no-store), `PATCH /api/positions/{id}` (rename), `DELETE /api/positions/{id}`, `POST /api/positions/{id}/start` ({kind: computer|friend|watch, level, colour}, returns {code, token, slot}).
  - `POST /api/rooms/{code}/reset-position`, `POST /api/rooms/{code}/take-over-side`, `POST /api/rooms/{code}/best-line`.
  - The computer-turn checks use `saved.autoplay_slots`. Automatic replies are skipped while autoplay is on, and `computer-move` passes `explicit=True`.
  - Rematch routes reseed from the origin.
  - The snapshot gains `origin: {name, plies, autoplay} | null`, and room summaries gain `origin` for Your games.
  - (FR1-FR7, NFR2, NFR3)
- [x] **Step 9. API, tests.** tests/core/test_saved_positions_api.py:
  - Save, list, rename and delete with the owner's token. Another player gets 404 and an invalid token 403 (FR2.2, NFR2).
  - Restoring on a second device lists the same positions (FR2.1).
  - Start computer, friend and watch games with a colour; the snapshot shows the saved FEN and its origin (FR4.1, FR5.1, FR5.3, FR6.1, FR6.2).
  - Reset in a computer game, and refused in an online friend game (FR5.2, FR6.2).
  - Watch: explicit computer moves for both sides, take-over, and a friend joining (FR7.1, FR7.3, FR7.4, FR7.5).
  - Best line with a fake engine, and its busy refusal (FR7.2, NFR3).
- [x] **Step 10. Frontend, implement.**
  - **static/js/api.js:** position calls and room calls.
  - **screens/game.js and app.js:**
    - A "Save position" button for seated players in playing games, followed by a notice "Saved. Find it in Training → Saved" with a link (FR1.1, FR1.3).
    - The "From saved: <name>" label (FR5.3, FR6.2) and "Back to the saved position" with confirmation (FR5.2).
    - The watch panel: Pause/Resume, Step, Take over White/Black and the best line. The paced client loop calls computer-move about every 1.5 s while not paused (FR7.1-FR7.3).
  - **training/hub-tabs.js:** a "saved" tab id.
  - **training/hub.js:** rows with several actions.
  - **training/saved.js:** the Saved tab loader and rows, with Watch / Play the computer / Play a friend / Rename / Delete; the start dialog (colour preselected and recommended, plus level); a rename dialog; a styled delete confirmation (FR3.1-FR3.4, FR4.1).
  - **view-model.js:** origin and watch state.
  - **Your games:** the origin label.
  - **CSS:** new rules using the existing tokens and 44 px targets (NFR4).
- [x] **Step 11. Frontend, tests.**
  - tests/js/saved.test.mjs: automatic name formatting, start-dialog default colour, row actions, view-model origin and watch state.
  - tests/test_saved_positions_browser.py (real Chromium):
    - Save from a computer game, open Training → Saved, play the computer from it and reset.
    - Rename and delete with confirmation.
    - Watch with pause, step and take-over, at 320, 390 and 1280 px.
    - Contrast checks extended for any new colours (FR1.1, FR1.3, FR3.1, FR3.3, FR3.4, FR5.2, FR7.1, FR7.3, NFR4).
- [x] **Step 12. Environment and build.** No new dependency or environment variable. Run the full suite (`uv run --frozen pytest -q -p no:warnings tests`, `node --test tests/js/`) and restore the regenerated screenshots afterwards (NFR6).
- [x] **Step 13. Documentation and traceability.** README.md (player help: saved positions) and HANDOVER.md (feature, tables, routes); code-summary.md and traceability.json in this folder.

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
