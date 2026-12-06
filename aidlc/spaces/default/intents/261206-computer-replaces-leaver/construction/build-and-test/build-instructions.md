# Build Instructions: The computer takes over from a player who left

JustChess has no compile or bundle step: the FastAPI server runs from source and the client is plain ES modules served as static files. "Building" means installing the locked dependencies and checking that the app starts and its tests pass.

## Prerequisites

- Python 3.14 and [uv](https://docs.astral.sh/uv/) (the project pins its dependencies in `uv.lock`).
- Node 24 for the JavaScript tests (no npm packages are needed).
- Optional: Docker, to run the PostgreSQL 17 round trip locally.
- Optional: Chromium or Chrome, for the browser tests (`JUSTCHESS_CHROMIUM` points to it).

## Install

```bash
uv sync --frozen
```

## Environment

- Local runs MUST set `DATABASE_URL=` empty, so the app and tests use the built-in SQLite database and never the production PostgreSQL named in `.env`. Never read or print `.env`.
- `JUSTCHESS_DB` (optional) picks the SQLite file; the tests point it into a temporary folder.
- `JUSTCHESS_TEST_DATABASE_URL` points the PostgreSQL tests at a disposable database. (The code step's unit-test instructions call it `JUSTCHESS_TEST_POSTGRES_URL`; the suite reads `JUSTCHESS_TEST_DATABASE_URL`.)
- No new setting comes with this work. The new `room_replacements` table is created at startup with the other runtime tables; `SCHEMA_VERSION` stays 5, so no migration step is needed.

## Run locally

```bash
DATABASE_URL= uv run --frozen uvicorn justchess.api:app --reload
```

## Build verification

```bash
DATABASE_URL= uv run --frozen pytest -q -p no:warnings --ignore-glob='*_browser.py'
node --test tests/js/
```

PostgreSQL 17 round trip:

```bash
docker run -d --rm --name justchess-test-pg -e POSTGRES_PASSWORD=test -p 127.0.0.1:55432:5432 postgres:17
JUSTCHESS_TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/postgres DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/test_postgres.py
docker stop justchess-test-pg
```

Browser tests (real Chromium through Playwright):

```bash
JUSTCHESS_CHROMIUM=$(command -v chromium || command -v google-chrome) DATABASE_URL= uv run --frozen pytest -q -p no:warnings tests/ -k browser
```

NFR3 timing check (Build and Test evidence, kept beside this file):

```bash
DATABASE_URL= uv run --frozen pytest -q -s -p no:warnings aidlc/spaces/default/intents/261206-computer-replaces-leaver/construction/build-and-test/test_nfr3_timing.py
```

CI (`.github/workflows/tests.yml`) runs the JavaScript tests and the whole Python suite, browser and PostgreSQL tests included, on every push and pull request.

## Troubleshooting

- **PostgreSQL tests all skip:** `JUSTCHESS_TEST_DATABASE_URL` is not set, or it uses the other variable name.
- **"connection refused" on port 55432:** the container is still starting; wait for `docker exec justchess-test-pg pg_isready -U postgres`.
- **Browser tests skip or fail to launch:** set `JUSTCHESS_CHROMIUM` to a Chromium or Chrome binary.
- **A test touches real data:** `DATABASE_URL` was not empty. Stop and rerun with `DATABASE_URL=`.
