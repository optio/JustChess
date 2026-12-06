# Developer Code Scan (focused: saved positions)

Run in the main chat on 2026-11-26 at the person's request (the subagent hand-off could not be checked by auto mode). Commit 863c18af60fe0fcb5605571d3a8c4d51a46762b7, source snapshot git:aa3f542d1214ac811a8d34c5ad2946f8d8925584. Read-only: no tests, builds, programs or database access.

## Developer Code Scan Results

### Scan Coverage
- **Analyzed deeply**:
  - justchess/games.py
  - justchess/db.py
  - justchess/players.py
  - justchess/api.py
- **Skimmed only**:
  - justchess/rooms.py (function list, create_computer_room, takeover)
  - justchess/computer.py (levels, reply settings)
  - justchess/endgames.py, justchess/puzzles.py, justchess/lessons.py (position fields, replay)
  - justchess/analysis.py (header)
  - static/js/training/hub.js, static/js/training/hub-tabs.js, static/js/training/endgame.js
  - static/js/api.js, static/js/app.js, static/js/screens/game.js (greps)
  - templates/
- **Left out**: .engines/, node_modules/, __pycache__/, generated screenshots, .env, database files, AI-DLC install and workspace.

### Packages Found
- justchess — Python package — Python 3 — FastAPI backend: rooms, games, players, computer opponent, trainers (lessons, puzzles, endgames).
- static/js — ES modules, no bundler — browser client: board, game screen, lobby, training hub.

### Build System
- **Type**: uv (pyproject.toml, uv.lock); no JS build step.
- **Config Files**: pyproject.toml, uv.lock, gameplay.yaml (levels and trainer limits).
- **Build Dependencies**: justchess.api → rooms, games, players, computer, engine, endgames, puzzles, lessons, db/postgres.

### APIs Discovered
- REST (FastAPI) — justchess/api.py — rooms (`POST /api/rooms`, `/api/rooms/{code}/join|moves|takeback|resign|hint|mode|rematch|...`), player (`POST /api/player/{create|restore|profile|nickname|regenerate|seats}`, `X-Player-Token` header), lessons, puzzles, endgames (`GET /api/endgames`, `GET /api/endgames/{id}`, `POST /api/endgames/{id}/play`).
- WebSocket — live room updates (`_add_socket_route`).

### Frameworks & Libraries
- FastAPI / Pydantic — HTTP API and request models.
- python-chess — rules, FEN, SAN, replay.
- Stockfish (local binary via justchess/engine.py queue) — computer replies, hints, endgame defender.
- SQLite locally, PostgreSQL (Neon) when DATABASE_URL is set.

### Test Coverage
- **Test Directories**: tests/ (pytest, API and real-Chromium browser tests), tests/core/, tests/js/ (node --test).
- **Test Frameworks**: pytest, node:test, CDP-driven Chromium.
- **Coverage Config**: absent.

### Code Quality Indicators
- **Linting**: none configured in repo (not verified in this focused run).
- **CI/CD**: GitHub Actions runs the test suite; Vercel deploys main to Production.
- **Documentation**: README.md and HANDOVER.md kept current; long module docstrings carry the business rules.

### Technical Debt Signals
- Schema version bumps do not migrate data: an older SQLite file is moved aside and PostgreSQL refuses unsupported versions (justchess/db.py:1-40). New persistent data must use the additive `RUNTIME_SCHEMA` pattern (`CREATE TABLE IF NOT EXISTS`, justchess/db.py:408-462).
- Games always replay from the standard starting position (`replay_board`, justchess/games.py:177-182); there is no custom start FEN for rooms.

## Handoff Summary
- **Intent-relevant finding**:
  - A room game can only start from the standard position, and its rules state comes from replaying stored moves (games.py:177). A position saved from a game can therefore be stored as its UCI move list, and a new room can be seeded by inserting those moves. That needs no change to the games table and keeps repetition and 50-move history correct.
  - A position given only as a FEN would need a start-FEN column (not possible additively under the current schema rules) or the stateless trainer path.
  - The endgame trainer already plays any FEN against the computer statelessly: `POST /api/endgames/{id}/play` with the whole move list (api.py:1336-1369, `_defender_reply` at api.py:1279). It is the natural model for "try it against the computer" without creating a room.
  - Per-user data can be keyed by `players.player_id` via `players.authenticate(conn, X-Player-Token)` (players.py:47).
  - The training hub accepts a new tab whose `load()` returns rows with an action button (hub-tabs.js, hub.js:140-282). `TAB_IDS` must be extended.
  - Computer levels come from `computer.LEVELS` (beginner, casual, club, strong, maximum).
- **Risks / follow-up**:
  - Never bump SCHEMA_VERSION for this feature: that would discard production data. Add a new table in RUNTIME_SCHEMA for both SQLite and PostgreSQL.
  - The game screen has no history navigation, so "store a situation" naturally means the current board of a game.
  - The engine queue is shared with live games; a computer-vs-computer demo must respect the same busy and refusal limits as the endgame defender.
