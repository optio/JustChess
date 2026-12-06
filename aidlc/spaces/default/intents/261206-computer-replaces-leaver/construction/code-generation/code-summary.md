# Code Summary: The computer takes over from a player who left

## Files changed

| File | Change |
|---|---|
| `justchess/db.py` | New additive runtime table `room_replacements` (room code, replaced game id, replaced player id, old seat-token hash, time). `SCHEMA_VERSION` stays 5. Docstring note. |
| `justchess/rooms.py` | `replace_left_opponent` (refusals 400/409 before any write; the seat swap from B to A when seat A left; stand-in at the chosen level; game uncounted; upsert of `room_replacements`). Also `replacement_view`, `replaced_match`, `welcome_back` and `is_replaced_game`, a new module-docstring section, and `delete_room` removes the new row. |
| `justchess/api.py` | `POST /api/rooms/{code}/replace-opponent` (`{token, level}`): presence works as for `/claim-win`; 503 inside the transaction rolls the switch back; the answer is the caller's seat-A snapshot; the computer's reply is asked for, then a broadcast; no push. The join route skips `mark_counted` for the replaced game, adds `welcomeBack: true` and links the new seat to the returning player. Snapshot field `replaced`. |
| `justchess/games.py` | `RoomView.replaced` and the snapshot's `replaced` key. |
| `justchess/live.py` | Each broadcast re-identifies seated sockets: a token that moved slots rebinds the socket with no `seat-moved`; a token with no seat makes the socket a watcher, as before. Docstring. |
| `justchess/summaries.py` | `summarize_replaced`: the friend who left gets `found: true` with `computerPlaysForYou` from seat B's view. Docstring. |
| `justchess/players.py` | `profile` also lists rooms where the computer replaced the player and nobody has taken that side yet (seat B, friend). |
| `static/js/api.js` | `replaceOpponent(code, token, level)`. |
| `static/js/view-model.js` | `claims.computerInstead` and its label, the `welcomeBack` notice, the live-region sentence for the switch. |
| `static/js/pass-along.js` | `stopLabel` "Stop the computer" and `REPLACED_NOTE` when `snapshot.replaced`. |
| `static/js/screens/game.js` | "Play the computer instead" button (`data-testid="computer-instead"`) beside claim win. It reuses the level dialog with its own title and text, and the stop button takes its label from `stopLabel`. |
| `static/js/app.js` | `onReplaceLeftOpponent` dep (the level is remembered). `followSeatSlot` updates the stored seat and the notification seat when a snapshot shows the device's token in another slot. |
| `static/js/room-flow.js` | `welcomeBack` join answer gives the `welcomeBack` notice in place of `staleSeat`. |
| `static/js/screen-state.js` | `welcomeBack` is a seat notice, so it goes away with a seat change. |
| `static/js/your-games.js` | "The computer is playing for you · CODE" label and "Take your seat" pill. |
| `README.md` | "When your opponent left" paragraph under "Pass-along and join requests". |
| Tests | New `tests/core/test_replace_left.py` (14 tests). One PostgreSQL scenario added to `tests/test_postgres.py`. Client tests added to `tests/js/view-model.test.mjs` (2), `tests/js/room-flow.test.mjs` (1) and `tests/js/your-games.test.mjs` (1). |

## Key decisions and deviations

- The design is followed as approved (D1-D7). Small additions:
  - `delete_room` removes the `room_replacements` row. The FK also cascades.
  - `screen-state.js` lists `welcomeBack` as a seat notice.
  - A live-region sentence announces the switch (NFR6).
- `stopLabel` appears only in the replaced case. Other `controlsFor` results keep their exact earlier shape, so the existing strict test is unchanged.
- The `computerPlaysForYou` summary is built from seat B's view:
  - `yourTurn` is false while the computer plays that side.
  - After "Stop the computer" the flag is false, but the game stays listed for the friend who left.
- No-push test: the leaver's own queued notification rows are deleted by D3. So the test checks that no outbox row was created at or after the switch, not that the count is unchanged.
- FR4.3 fix after the build: the live-region rule announced a person taking the computer's seat as "Your opponent joined." because the general join check ran first. The take-over check now runs first, so both players hear "Your friend took over from the computer." A test was added in `tests/js/view-model.test.mjs`. This also corrects the same message for existing stand-in rooms.
- Known limit: the friend who left is recognised only while the replaced game is current and the computer (or nobody) holds their side. After "Stop the computer" or a new game, their "Your games" row stops saying "The computer is playing for you".
- The PostgreSQL fixture reads `JUSTCHESS_TEST_DATABASE_URL`. unit-test-instructions.md names `JUSTCHESS_TEST_POSTGRES_URL`, which the suite does not read.

## Test results

- Baseline before changes:
  - `DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/core/test_stand_in.py`: 11 passed.
  - `node --test tests/js/view-model.test.mjs`: 11 passed.
  - Full Python suite (browser files ignored): 462 passed, 19 skipped.
- `DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/core/test_replace_left.py`: 14 passed.
- `JUSTCHESS_TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/postgres DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/test_postgres.py`: 24 passed, against disposable PostgreSQL 17 in docker.
- `node --test tests/js/`: 246 passed.
- `DATABASE_URL= uv run --frozen pytest -q -p no:warnings --ignore-glob='*_browser.py'`: 476 passed, 20 skipped. The extra skip is the new PostgreSQL test when no URL is set.
- Browser (Playwright) suite: not run, as instructed.
