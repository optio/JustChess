# Unit Test Instructions: Saved Positions

## Framework and setup

- Python: pytest through uv. The repo's existing configuration in pyproject.toml applies. Tests build the app with `create_app(db_path=<tmp>)` and a temporary SQLite database. They never touch `.env`, `justchess.sqlite3` or any external PostgreSQL database.
- The engine is replaced by the test suite's existing fake engine and openers (see tests/core/conftest.py and the computer-room tests). No real Stockfish is needed for the API tests.
- JavaScript: Node's built-in runner (`node --test`) for pure modules.
- Browser: the existing real-Chromium harness (`tests.test_game_screen`: `live_server`, `browser`, `Page`). It uses the local Stockfish when installed, and the computer tests skip otherwise, as today.

## Commands for this work only

```bash
uv run --frozen pytest -q -p no:warnings tests/core/test_saved_positions_api.py
node --test tests/js/saved.test.mjs
uv run --frozen pytest -q -p no:warnings tests/test_saved_positions_browser.py
```

After the browser run, restore any regenerated screenshots:
`git checkout -- aidlc/spaces/default/intents/*/construction/code-generation/screenshots/`.

## Expected coverage

The Minimal strategy applies: at least one test per FR and NFR in requirements.md (FR1-FR7, NFR1-NFR6), and a happy path for each new component (saved.py, the API routes, engine line, saved.js and hub rows). The express scope has no line-coverage floor. The existing suite must stay green; Build and Test runs it in full.

## Mocking and stubbing

- Engine: the existing fake opener answers fixed moves. For the best line, the fake `play` returns `info={"pv": [...]}`.
- Time: the injected `clock` from `create_app`.
- Player identity: create players through `POST /api/player/create` and pass the returned token in `X-Player-Token`.

## Test data

- Games are created through the public API (a computer room or a friend room joined by a second token), with a few legal moves played before saving.
- Each test uses its own temporary database. No shared fixtures write outside `tmp_path`.
