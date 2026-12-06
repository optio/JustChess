# Unit Test Instructions: The computer takes over from a player who left

## Framework and setup

- Python: pytest through uv (`pyproject.toml`, `uv.lock`); FastAPI `TestClient`; the built-in SQLite database per test (fixtures in `tests/core/conftest.py`). Local runs must set `DATABASE_URL=` empty so the production database is never used.
- JavaScript: Node's built-in test runner (`node --test`), plain ES modules, no extra dependencies.
- PostgreSQL round trip: `tests/test_postgres.py` runs only when `JUSTCHESS_TEST_POSTGRES_URL` points to a disposable PostgreSQL 17 (for example `docker run --rm --name justchess-test-pg -e POSTGRES_PASSWORD=test -p 127.0.0.1:55432:5432 postgres:17`); CI provides one.

## Commands (this work's tests only)

```bash
DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/core/test_replace_left.py
node --test tests/js/view-model.test.mjs tests/js/your-games.test.mjs tests/js/room-flow.test.mjs
JUSTCHESS_TEST_POSTGRES_URL=postgresql://postgres:test@127.0.0.1:55432/postgres DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/test_postgres.py -k replace
```

Baseline before any change (Step 2): `DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/core/test_stand_in.py` and `node --test tests/js/view-model.test.mjs`.

## Scope (Minimal strategy)

About 14 requirement-driven tests:

- **Rooms level:** (a) seat A replaces B; (b) seat B replaces A with the swap; (c) refused while only away or finished; (d) stays uncounted after a join.
- **API and live:** (e) route answer; (f) 503 with rollback; (g) 403; (h) welcome back; (i) summaries; (j) live socket rebound; (k) no push.
- **PostgreSQL:** one swap round trip.
- **Client:** `computerInstead`; the "Stop the computer" label; the Your games row; the welcome-back notice.

## Coverage

No coverage floor applies to the express plan. The full existing suite must stay green; Build and Test runs it.

## Mocking and test data

- **Time:** make the opponent "left" by moving the injected clock past `gameplay.abandon_after` (or setting a short `claim_win_away_hours` in a test gameplay config), as the existing claim-win tests do. Never sleep.
- **Engine:** use the existing fake or unavailable engine fixtures from `tests/core/conftest.py` for the 503 case and to avoid real Stockfish searches.
- **Rooms:** create rooms through the API or `rooms`/`games` helpers in each test.
- **Sockets:** use the hub test doubles from `tests/core/test_live.py`.
