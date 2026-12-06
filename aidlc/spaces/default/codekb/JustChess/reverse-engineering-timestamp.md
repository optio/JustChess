# Reverse Engineering Timestamp

## Run Record

- Date: 2026-12-06
- Commit: 60635fd800d7f63cdcfad7999e5e0ea7a8d5a2dd
- Intent: computer-replaces-leaver (GitHub issue #2)

Focused Minimal scan for issue #2 (the computer takes the place of a player who left an online game). Ten files were read deeply: rooms, games, api, db, players and saved on the server, and view-model, screens/game, app and api in the client. live.py, pass-along.js, gameplay settings and the test file names were skimmed. The store was STALE (saved positions had landed since the last run), so the earlier prose is kept, the saved-positions changes are recorded (saved_positions, room_origins, /api/positions routes, reset-position, take-over-side, best-line, watch mode), and only this run's coverage is claimed below. The previous run's deep paths (games, db, players, api) were read deeply again here, so they appear under `analyzed` rather than being demoted. Its shallow paths stay shallow, except the four client files this run read deeply. No application edits, tests, builds or database access.

Previous run: 2026-11-26, commit 863c18af60fe0fcb5605571d3a8c4d51a46762b7 (intent saved-positions).

## Scope of Analysis

```yaml
scope_version: 1
kind: partial
intent: computer-replaces-leaver
fingerprint: 83b37860b45b8056dec4e2fe0eecee71b5e9f310
analyzed:
  paths:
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
  components:
    - Rooms Module
    - Games Module
    - Game API
    - App Factory and Services
    - Persistence (SQLite)
    - Player Profiles API
    - Saved Positions
    - Computer Stand-in
    - Seat Presence and Claim Win
    - Room Modes and Seat Moves
    - View Model
    - Game Screen
    - App Shell and Router
    - HTTP Client
shallow:
  paths:
    - justchess/live.py
    - static/js/pass-along.js
    - justchess/gameplay.py
    - tests/core/
    - justchess/computer.py
    - justchess/endgames.py
    - justchess/puzzles.py
    - justchess/lessons.py
    - justchess/analysis.py
    - static/js/training/
    - templates/index.html
    - static/js/player-identity.js
    - static/js/share-dialog.js
    - static/js/screens/blunder-dialog.js
    - tests/js/player-identity.test.mjs
    - tests/test_player_identity_browser.py
    - justchess/postgres.py
    - static/js/seat-store.js
    - static/js/settings.js
    - static/js/settings-panel.js
    - static/js/boot.js
    - static/js/share.js
    - static/js/board/board.js
    - static/js/board/interaction.js
    - static/js/layout.js
    - static/js/screens/overlay.js
    - static/js/screens/win-sequence.js
    - static/css/board.css
    - static/css/tokens.css
    - app.py
    - pyproject.toml
    - .env.example
    - tests/js/settings.test.mjs
    - tests/js/seat-store.test.mjs
    - justchess/
    - static/js/
    - static/css/
    - static/sw.js
    - templates/
    - lessons/
    - endgames/
    - stockfish_install.py
    - scripts/curate_puzzles.py
    - gameplay.yaml
    - tests/core/test_db.py
    - tests/core/conftest.py
    - tests/test_envfile.py
    - tests/
    - README.md
    - uv.lock
    - puzzles/
    - static/demo/
    - static/ASSETS.md
```
