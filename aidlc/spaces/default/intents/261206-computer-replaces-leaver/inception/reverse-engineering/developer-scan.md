# Developer Code Scan: computer replaces the player who left (issue #2)

Focused, read-only scan at commit 60635fd800d7f63cdcfad7999e5e0ea7a8d5a2dd (2026-12-06). No tests, builds or programs were run.

## Developer Code Scan Results

### Scan Coverage
- **Analyzed deeply**:
  - justchess/rooms.py
  - justchess/games.py
  - justchess/api.py
  - justchess/db.py
  - justchess/players.py
  - justchess/saved.py
  - static/js/view-model.js
  - static/js/screens/game.js
  - static/js/app.js
  - static/js/api.js
- **Skimmed only**:
  - justchess/live.py (`broadcast_local`, `notify_seat_moved`, `_handshake`, `connected_slots`)
  - static/js/pass-along.js (`controlsFor`)
  - gameplay.yaml and justchess/gameplay.py (`rooms.claim_win_away_hours`)
  - tests/ and tests/core/ (file names only: test_stand_in.py, test_sides.py, test_takeover_api.py, test_rooms.py and others)
- **Left out**:
  - __pycache__/ folders, .venv/, node_modules/ and other gitignored files
  - the AI-DLC install and workspace (.claude/, aidlc/), except the existing code knowledge base, which was read for the merge

### Packages Found
- justchess — Python application package — Python 3.11+ — FastAPI routes, room/game domain, persistence, engine coordination
- static/js — plain browser ES modules — JavaScript — single-page client (router, view models, screens, HTTP and live clients)

### Build System
- **Type**: uv (non-packaged project); no frontend bundler
- **Config Files**: pyproject.toml, uv.lock, gameplay.yaml
- **Build Dependencies**: api.py -> rooms, games, players, saved, computer, engine, live, db; rooms -> games (and lazily players); saved -> games, players, rooms; app.js -> api.js, view-model.js, screens/game.js, pass-along.js, computer.js, room-flow.js, live.js

### APIs Discovered
- REST (FastAPI) — justchess/api.py — about 55 HTTP routes plus one WebSocket (/ws/{code}); the ones relevant here: POST /api/rooms/{code}/join, /mode, /claim-win, /side, /rematch, /computer-move, /takeback, /resign, /hint, /join-request/answer, /takeover-request, /reset-position, /take-over-side, /best-line, /api/positions*, /api/player/{action}
- HTTP client — static/js/api.js — one method per route; seat token in the body or the X-Seat-Token header; player token in X-Player-Token for /api/positions

### Frameworks & Libraries
- FastAPI / Starlette / Pydantic — versions in uv.lock (not re-verified in this run) — HTTP, WebSocket, request models
- python-chess — uv.lock — rules, SAN, replay
- sqlite3 (stdlib) / psycopg 3 — uv.lock — persistence through the db.py/postgres.py adapter
- Stockfish via justchess/engine.py — computer replies, hints, best line

### Test Coverage
- **Test Directories**: tests/core/ (domain and API), tests/ (browser and integration), tests/js/ (Node)
- **Test Frameworks**: pytest with httpx; Node built-in test runner; optional Chromium browser checks
- **Coverage Config**: absent

### Code Quality Indicators
- **Linting**: no linter or formatter configured in pyproject.toml
- **CI/CD**: not inspected in this focused run
- **Documentation**: strong module docstrings that state each business rule (rooms.py, games.py, api.py, saved.py, view-model.js, game.js)

### Technical Debt Signals
- justchess/api.py (2204 lines) mixes services, orchestration and every route group; static/js/app.js (1174 lines) and screens/game.js (1045 lines) are large orchestrators.
- Seat-related state is keyed by slot in several places (rooms.wins_a/wins_b, rooms.rematch_requested_by, push_subscriptions.slot, alert_records.slot, live_presence.slot, the live hub's Connection.slot, the browser seat store's slot), so moving a person between slots touches many tables.
- The live hub binds a socket's slot at hello. `broadcast_local` only demotes a socket whose credential matches no seat; it never re-binds a socket whose token now holds the other slot.
- Mode rules are spread over rooms.set_mode, rooms.can_switch_side, saved.computer_slots, api._refuse_in_computer_room and pass-along.js controlsFor.

## Handoff Summary
- **Intent-relevant finding**: the computer stand-in exists only for a friend room that is still **waiting** (`rooms.set_mode(..., "computer")` -> `_start_stand_in`, rooms.py:577-647). `set_mode` refuses an online room with 409 "A friend has already joined" (rooms.py:595) and refuses every seat but A (rooms.py:589). The computer may sit only in seat B: `CHECK (is_computer = 0 OR slot = 'B')` and `CHECK ((is_computer = 1) = (token_hash IS NULL))` (db.py:110-111). Claim win needs the opponent's presence to be `abandoned`, meaning not connected and last seen more than `rooms.claim_win_away_hours` ago (24 h, gameplay.yaml:63; rooms.seat_presence rooms.py:431; api.claim_win api.py:1952-1970). The game screen shows "Claim win (opponent left)" from `claimsOf` (view-model.js:324-333), which turns it off in every computer-mode room.
- **Risks / follow-up**:
  1. A stand-in join gives the joiner a fresh token (`_take_over_computer_seat`, rooms.py:347-355), and any visitor with the link takes the seat. Issue #2 wants the friend who left to get their side back, so the leaver's old token hash (and `seats.player_id` link) must be kept somewhere, for example an additive runtime table next to `room_stand_ins`, and matched on join.
  2. When seat A left, the remaining player moves to seat A. Every slot-keyed field must move with them: `rooms.wins_a/wins_b` swap, the current game's `white_slot`, `rematch_requested_by`, `push_subscriptions`/`alert_records` slot, `seats.player_id`, `live_presence`. Because `token_hash` is UNIQUE and seat B must be the computer with NULL hash, free B's hash before giving it to A. The live hub's sockets keep `conn.slot` = "B" (live.py:152-166), and the browser seat store keeps slot "B", so both need re-binding (for example by sending `seat-moved` and making the client re-open the room, or by re-identifying on broadcast).
  3. Counting: the join route counts the current game after any created seat (`games.mark_counted` in api.join_room, api.py:1652-1654). Issue #2 says the game is uncounted from the switch on, so returning must not count it again. Stand-in rematches are already uncounted (`counted=not rooms.is_stand_in`, api.py:2006).
  4. Computer mode turns things off: claim-win and claim-draw answer 409 in computer rooms (`_refuse_in_computer_room`, api.py:869-874), and the UI hides claims there. "Claim win keeps working" needs an explicit decision about whether claim-win stays offered after the switch.
  5. Computer mode turns things on: switch side at any time (`can_switch_side`, rooms.py:654-662), takeback, hint, resign, and "Wait for a friend instead" for stand-in rooms (`pass-along.js controlsFor`; `set_mode(..., "waiting")` deletes the computer seat). Decide which of these the new mode keeps.
  6. Engine required: `/mode` with computer rolls back with 503 when the engine is unavailable (api.py:1794-1795). The computer replies through `request_reply` (serverless lease) or `ask_reply` and plays the slots from `saved.computer_slots` (B only outside watch rooms).
  7. Reusable pieces: the level dialog (`buildLevelDialog`, game.js:193-245; its text already says the friend takes over from the current position), `api.setMode(code, token, "computer", level)`, the snapshot `standIn` flag, the announcement "Your friend took over from the computer." (view-model.js:547-548), and `players.profile` treating stand-in rooms as friend seats.
