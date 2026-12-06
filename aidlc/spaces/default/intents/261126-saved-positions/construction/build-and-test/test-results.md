# Test Results: Saved Positions

Run on branch `feature/saved-positions` (Raspberry Pi 5, Linux 6.12), finished 2026-12-05T23:20:16Z.

## Build

Success. No compile step. `uv sync --frozen` dependencies are unchanged, and the app started under uvicorn on a throwaway SQLite file (port 8765) and served `/`.

## Test runs

| Command | Where it ran | Exit | Total | Passed | Failed | Skipped |
|---------|--------------|------|-------|--------|--------|---------|
| `node --test tests/js/` | Node 24 | 0 | 242 | 242 | 0 | 0 |
| `uv run --frozen pytest -q -p no:warnings tests` (full suite, SQLite, includes the new API tests and the real-Chromium browser tests) | Python + real Chromium | 0 | 519 | 501 | 0 | 18 |
| `JUSTCHESS_TEST_DATABASE_URL=… uv run --frozen pytest -q -p no:warnings tests/test_postgres.py` | Disposable PostgreSQL 17 (docker `postgres:17`, port 55432) | 0 | 23 | 23 | 0 | 0 |

- The unit-scoped commands in unit-test-instructions.md (`test_saved_positions_api.py`, `saved.test.mjs`, `test_saved_positions_browser.py`) are part of the two full-suite commands above, so each ran once.
- The 18 skips are the PostgreSQL cases (no `JUSTCHESS_TEST_DATABASE_URL` in the full run, then run separately above) and other environment-gated cases. None of them is a saved-positions test.
- The browser runs regenerated the footer screenshots of intent 261115-compact-player-footer. They were restored with `git checkout -- …/screenshots/` as the instructions say.

## Added in this stage

`tests/test_postgres.py::test_postgres_saved_positions_round_trip` runs on real PostgreSQL: save, list, rename, start a friend game at the saved board, delete the position while the game keeps it, and `SCHEMA_VERSION` still 5. Before this, no test exercised the new tables on PostgreSQL (NFR1).

## NFR5 timing (local uvicorn, SQLite, curl `time_total`)

| Call | Runs | Slowest |
|------|------|---------|
| `POST /api/positions` (save) | 5 | 7.7 ms |
| `GET /api/positions` (list) | 5 | 2.2 ms |
| `PATCH /api/positions/{id}` (rename) | 5 | 5.9 ms |
| `DELETE /api/positions/{id}` | 1 | 5.3 ms |

## Coverage

The express scope sets no line-coverage floor and the Testing Contract defines none. No coverage command was required or run.

## Failures

None.
