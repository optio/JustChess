# Build Instructions: Saved Positions

JustChess is a Python (FastAPI) server with plain ES-module JavaScript in `static/`. There is no compile or bundle step: "building" means installing the locked dependencies and starting the app. Saved positions adds no package and no environment variable.

## Dependencies

```bash
uv sync --frozen          # Python packages from uv.lock (no changes from this work)
node --version            # Node 24 runs the JavaScript tests; no npm packages are needed
```

## Environment

- Settings come from the shell or from `.env` at the project root (git-ignored). A variable set in the shell wins over the file.
- For local runs and timing, point the app at a throwaway SQLite file and clear `DATABASE_URL`, so a production URL in `.env` is never used:

  ```bash
  DATABASE_URL= JUSTCHESS_DB=<path to a throwaway>.sqlite3 STOCKFISH_AUTO_INSTALL=0 \
    uv run uvicorn app:app --host 127.0.0.1 --port 8765
  ```

- The two new tables (`saved_positions`, `room_origins`) are created at start-up through the additive runtime schema on both SQLite and PostgreSQL. `SCHEMA_VERSION` stays 5, so no migration or data reset is needed.

## Build verification

- The app starts and serves `/` (checked above on port 8765).
- `GET /api/positions` with a player token answers `200` with `{"positions": [...]}` and `Cache-Control: no-store`.

## PostgreSQL verification (disposable database only)

Never use the application database. A local throwaway PostgreSQL 17, matching CI:

```bash
docker run -d --rm --name justchess-test-pg -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e POSTGRES_DB=justchess_test -p 127.0.0.1:55432:5432 postgres:17
JUSTCHESS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55432/justchess_test \
  uv run --frozen pytest -q -p no:warnings tests/test_postgres.py
docker stop justchess-test-pg      # --rm removes the container
```

## Troubleshooting

- **PostgreSQL tests skip:** `JUSTCHESS_TEST_DATABASE_URL` is not set. The suite clears `DATABASE_URL` on purpose.
- **Computer and browser tests skip:** no local Stockfish or Chromium was found. Set `JUSTCHESS_CHROMIUM` to a Chrome/Chromium binary to run the browser tests.
- **Screenshots changed after a browser run:** restore them with `git checkout -- aidlc/spaces/default/intents/*/construction/code-generation/screenshots/`.
