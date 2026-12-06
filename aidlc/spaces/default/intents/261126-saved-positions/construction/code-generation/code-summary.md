# Code Summary: Saved Positions

Built in the main chat at the person's request, because auto mode could not check the subagent hand-off.

## Files

Created:
- `justchess/saved.py`: save, list, rename, delete, start; room origins, reset, take-over, and the computer's seats while watching.
- `static/js/training/saved.js`: the Saved tab, its rows, and the start, rename and delete dialogs.
- `tests/core/test_saved_positions_api.py` (15 tests), `tests/js/saved.test.mjs` (7 tests), `tests/test_saved_positions_browser.py` (4 runs: one full flow, plus watch at 320, 390 and 1280 px).

Modified:
- `justchess/db.py`: runtime tables `saved_positions` and `room_origins`; `SCHEMA_VERSION` unchanged (5).
- `justchess/games.py`: `seed_moves`, `reset_to`, and takeback `floor`.
- `justchess/rooms.py`: `delete_room` also removes `room_origins`.
- `justchess/engine.py`: `submit(..., line=True)` and `Ticket.line()` (PV via `INFO_PV`, only when asked).
- `justchess/api.py`:
  - Request models and `_add_saved_routes`: positions CRUD and start, reset-position, take-over-side, best-line.
  - The computer-turn checks use `saved.computer_slots` (explicit asks while watching), and the snapshot gains `origin`.
  - Takeback floor, rematch reseeding, and a best-line rate limiter.
- `justchess/summaries.py`: `origin` (the position name) in Your games summaries.
- `static/js/api.js`: position and room calls, and `X-Player-Token` for position routes.
- `static/js/app.js`: Saved tab registration and context, starting rooms from a position, save, reset, take-over, and the paced watch loop (`WATCH_DELAY_MS` 3 s) with the best line.
- `static/js/screens/game.js`: saved row (Save position and its notice with a link, the origin label, Back to the saved position with a confirm, the watch panel).
- `static/js/view-model.js`: `savedOf`, the watch status, and a board that can't be played while watching.
- `static/js/computer.js`: no automatic resume while watching.
- `static/js/training/hub.js`: rows with several actions, `countText`, and `reload`.
- `static/js/training/hub-tabs.js`: `saved` tab id.
- `static/js/your-games.js`: "From saved: …" label.
- `static/css/app.css`, `static/css/training.css`: new rules using the existing tokens and 44 px targets.
- `tests/fakes/fake_uci.py`: prints an `info … pv` line before `bestmove`, for the best line.
- `tests/core/test_summaries.py`: the new `origin` field.
- `tests/test_u5_trainer_browser.py`, `tests/test_u6_endgame_browser.py`: Saved in the tab list and keyboard order.
- `README.md`: "Saved positions" section and the hub tab list.
- `HANDOVER.md`: checkpoint.

## Key decisions

- **Storage.** A position is stored as its move list. Games from it are seeded by inserting those moves, so the replay rules keep the full history. The two new tables use the additive runtime schema, so production data is kept.
- **Watch rooms.**
  - A watch room is a friend room whose seat B the computer stands in for (the existing stand-in), plus `room_origins.autoplay`.
  - While autoplay is on, nothing moves unless the viewer's page asks (`computer-move`, explicit), so pace, pause and step are client-side.
  - A friend opening the link takes seat B through the existing stand-in join, which turns the room online and ends autoplay.
  - The spec mentioned the take-over request; the direct stand-in join was used because it is the existing behaviour for computer-held seats.
- **Reset and takeback.** Reset is refused in online friend rooms (assumption in requirements). Takeback cannot go before the saved position.
- **Watch pace.** One move every 3 s, because the computer-move limit is 30 calls a minute per address. The best line has its own limiter at the same rate.

## Tests run

- `uv run --frozen pytest -q -p no:warnings tests/core/test_saved_positions_api.py`: 15 passed.
- `uv run --frozen pytest -q -p no:warnings tests/core`: 185 passed.
- `node --test tests/js/`: 242 passed (7 new).
- `uv run --frozen pytest -q -p no:warnings tests/test_saved_positions_browser.py`: 4 passed (real Chromium, fake engine).
- Full suite `uv run --frozen pytest -q -p no:warnings tests`: 499 passed, 18 skipped, 2 failed. Both failures were tests that list the Training tabs (`tests/test_u5_trainer_browser.py`, `tests/test_u6_endgame_browser.py`), which now include Saved. They were updated and rerun: 3 passed. The regenerated footer screenshots were restored.

## Not executed here

- The PostgreSQL run of the new tables: it needs a disposable PostgreSQL service (`JUSTCHESS_TEST_DATABASE_URL`), which is not running. The tables use the same runtime-schema path as the existing ones; CI runs SQLite.
- NFR5 (1 s answers) is not measured separately. The browser runs exercise every route against the local server without delays.

## Deviations from the plan

- FR7.4 uses the stand-in join instead of a take-over request (see above).
- No new colours were introduced, so `contrast.js` needed no new checks.
