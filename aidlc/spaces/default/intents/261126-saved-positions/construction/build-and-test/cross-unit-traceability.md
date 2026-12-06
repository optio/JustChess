# Cross-Unit Traceability: Saved Positions

**Verdict: PASS.** All 28 requirement IDs from requirements.md are built. None is uncovered. This express workflow has no Units, so "Unit" below is the single stage-level build.

Source: `aidlc engine sensor-traceability --stage build-and-test` (run during this stage), plus the tests named in code-generation/traceability.json.

| ID | Covered | Owning stage / Unit | Built in | Tested by |
|----|---------|---------------------|----------|-----------|
| FR1.1 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (save needs a seat and a playing game); browser save flow (Chromium) |
| FR1.2 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (save lists with automatic name) |
| FR1.3 | Yes | code-generation / (none) | static/js/screens/game.js | browser save flow: notice link to Training → Saved (Chromium) |
| FR1.4 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (20 saves per game, then refused) |
| FR2.1 | Yes | code-generation / (none) | justchess/saved.py (verified by test_saved_positions_api.py) | test_saved_positions_api.py (positions follow the player link) |
| FR2.2 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (only the owner) |
| FR3.1 | Yes | code-generation / (none) | static/js/training/saved.js | saved.test.mjs (Node); browser Saved tab (Chromium) |
| FR3.2 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py; saved.test.mjs |
| FR3.3 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (rename checks); browser rename (Chromium) |
| FR3.4 | Yes | code-generation / (none) | static/js/training/saved.js | test_saved_positions_api.py; browser delete with confirm (Chromium) |
| FR4.1 | Yes | code-generation / (none) | static/js/training/saved.js | saved.test.mjs (default colour); test_saved_positions_api.py (colour on start) |
| FR5.1 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (play the computer); browser (Chromium) |
| FR5.2 | Yes | code-generation / (none) | justchess/games.py | test_saved_positions_api.py (reset); browser reset (Chromium) |
| FR5.3 | Yes | code-generation / (none) | static/js/your-games.js | test_saved_positions_api.py (summaries origin); test_summaries.py |
| FR5.4 | Yes | code-generation / (none) | justchess/games.py | test_saved_positions_api.py (takeback 409 at the position) |
| FR6.1 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (friend game); test_postgres.py (friend start on PostgreSQL) |
| FR6.2 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (no reset online; pass-along reset) |
| FR7.1 | Yes | code-generation / (none) | static/js/app.js | test_saved_positions_api.py; browser watch pause/step at 320/390/1280 px (Chromium) |
| FR7.2 | Yes | code-generation / (none) | justchess/engine.py | test_saved_positions_api.py (best line); browser best line (Chromium) |
| FR7.3 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py; browser take over (Chromium) |
| FR7.4 | Yes | code-generation / (none) | justchess/saved.py (verified by test_saved_positions_api.py) | test_saved_positions_api.py (a friend takes the computer's side) |
| FR7.5 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (reset in watch) |
| NFR1 | Yes | code-generation / (none) | justchess/db.py | test_saved_positions_api.py (SQLite schema-5 upgrade); test_postgres.py (real PostgreSQL 17, added in this stage) |
| NFR2 | Yes | code-generation / (none) | justchess/saved.py | test_saved_positions_api.py (foreign token, invalid moves, long name) |
| NFR3 | Yes | code-generation / (none) | justchess/api.py | test_saved_positions_api.py (busy and 503 refusals) |
| NFR4 | Yes | code-generation / (none) | tests/test_saved_positions_browser.py | browser at 320/390/1280 px, 44 px targets (Chromium); u5/u6 keyboard tab order (Chromium) |
| NFR5 | Yes | code-generation / (none) | tests/test_saved_positions_browser.py | timed on a local uvicorn server in this stage (see test-results.md) |
| NFR6 | Yes | code-generation / (none) | tests/core/test_saved_positions_api.py | full pytest and node suites (see test-results.md) |

## Uncovered elements

None.
