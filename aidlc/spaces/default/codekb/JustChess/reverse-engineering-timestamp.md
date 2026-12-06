# Reverse Engineering Timestamp

## Run Record

- Date: 2026-11-26
- Commit: 863c18af60fe0fcb5605571d3a8c4d51a46762b7
- Source snapshot: git:aa3f542d1214ac811a8d34c5ad2946f8d8925584
- Store generation reviewed: sha256:39abb53cabd28af9aec4627534abd31efb64f2be6d5c894d96582b6a46b46190

Minimal focused scan for saved positions, done in the main chat at the person's request. Four backend files were read deeply (games, db, players, api). Rooms, computer, trainers and the training-hub client were skimmed. The store was STALE, so its earlier prose is kept as historical context and its previously deep paths are now listed as shallow. No application edits, tests, builds or database access.

## Scope of Analysis

```yaml
scope_version: 1
kind: partial
intent: saved-positions
fingerprint: 03cc5a2b9aadcf3ec06d8ddaea767af5a67acae8
analyzed:
  paths:
    - justchess/games.py
    - justchess/db.py
    - justchess/players.py
    - justchess/api.py
  components:
    - Games Module
    - Player Profiles API
    - Saved Position Seams
    - Endgame Trainer
shallow:
  paths:
    - justchess/rooms.py
    - justchess/computer.py
    - justchess/endgames.py
    - justchess/puzzles.py
    - justchess/lessons.py
    - justchess/analysis.py
    - static/js/training/
    - static/js/api.js
    - static/js/app.js
    - static/js/screens/game.js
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
    - static/js/view-model.js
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
