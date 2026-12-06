# Code Structure

> Historical baseline retained from earlier scans. The Current footer sections below supersede conflicting identity/presentation statements. Outside-focus prose is preserved, not newly verified.

| Location | Responsibility |
|---|---|
| app.py | Environment load and ASGI entry point |
| justchess/api.py | App factory, lifecycle, route handlers and services |
| justchess/db.py, postgres.py, rooms.py, games.py, summaries.py | Schema, persistence and room/game domain |
| justchess/live.py, security.py, ratelimit.py, housekeeping.py | Live sessions, request controls and cleanup |
| justchess/engine.py, computer.py, analysis.py | UCI queue, computer orchestration and move warnings |
| justchess/lessons.py, puzzles.py, endgames.py | Validated training catalogs and move adjudication |
| justchess/notifications.py, vapid.py | Subscription validation, event claims and key management |
| justchess/envfile.py, gameplay.py; gameplay.yaml | Startup configuration |
| static/js/ | Plain ES-module shell, functional state/view models, board, game and training UI |
| static/css/; templates/index.html; static/sw.js | Styles, shared HTML shell and notification worker |
| lessons/; endgames/; puzzles/ | Authored walkthroughs/positions and generated puzzle catalogs |
| stockfish_install.py; scripts/curate_puzzles.py | Verified engine provisioning and offline puzzle curation |
| tests/core/, tests/, tests/js/ | Python, browser/integration and Node regression checks |
| pyproject.toml; uv.lock; .env.example; README.md | Dependencies, lock, configuration example and operation guide |

Generated puzzle rows, demo files, binary fonts/pieces and the broad test suite were inventoried rather than individually deeply read. AI-DLC installation/workspace files, secrets, database files, dependencies and caches are excluded from application analysis.


## Focused additions and classification

- Repository/adapter: justchess/db.py and postgres.py select storage and translate the narrow SQL/row/error contract.
- Model/service: rooms.py defines room-scoped Seat and Room, token transfer and slot-based scores; games.py snapshot sections expose no nickname/player identifier.
- Frontend model/utility: seat-store.js, settings.js, view-model.js and board/interaction.js.
- Frontend presentation: settings-panel.js, board/board.js, screens/overlay.js, screens/win-sequence.js; tokens.css/board.css; templates/index.html.
- Controller/orchestration excerpts: api.py continue routes and app.js end lifecycle/fragment handling; screens/game.js private-link row. These larger files were only skimmed in this run.
- Tests deeply inspected: tests/js/seat-store.test.mjs and settings.test.mjs. Broader route/room/result/browser/PostgreSQL tests were located, not deeply reverified.


## Current footer change surface

- templates/index.html: persistent footer outside the route main; nickname form, recovery anchor, copy/regenerate buttons and live status paragraph.
- static/js/player-identity.js: credential store/client plus mountPlayerFooter DOM controller.
- static/css/app.css: footer-only rules at lines 666–670; broad form/link flex rows, margins, 44px input and explanatory paragraphs. Only relevant style sections were skimmed.
- static/js/share-dialog.js and screens/blunder-dialog.js: deeply read modal patterns.
- tests/js/player-identity.test.mjs: pure identity-client checks; tests/test_player_identity_browser.py: actual recovery/footer interactions.
- static/js/app.js: skimmed mounting/onChange/startup integration; README player-help section skimmed.

## Saved-positions change surface (2026-11-26)

- justchess/db.py: `RUNTIME_SCHEMA` for an additive table; justchess/players.py: `authenticate` for ownership.
- justchess/games.py: `replay_board`, `start_game`, `create_computer_game`, move rows (seeding a room with moves).
- justchess/api.py: route groups `_add_player_routes`, `_add_room_routes`, `_create_computer_room`, `_add_endgame_routes` (stateless play model).
- static/js/training/hub-tabs.js, hub.js: new tab; static/js/training/endgame.js and endgame-state.js: board-against-computer screen to reuse; static/js/screens/game.js: where a "save this position" action would sit; static/js/api.js: HTTP client.

