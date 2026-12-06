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

## Seats, claims and computer stand-in: file map (2026-12-06 focused scan)

| File | Classification | What it holds for this area |
|---|---|---|
| justchess/rooms.py | Service + repository | Room/Seat dataclasses, `find_seat`/`authorize_seat`, `join_room` and `_take_over_computer_seat`, `seat_presence`/`is_abandoned`, `record_result`, `set_mode`/`_start_stand_in`/`_back_to_waiting`, `can_switch_side`/`switch_side`, join and takeover requests (`answer_request`, `_hand_over_seat`), `delete_room` (also clears `room_stand_ins`, `room_origins`) |
| justchess/games.py | Service + model | Game lifecycle (`start_pass_along`, `mark_counted`, `mark_playing`, rematch starters), `apply_move`, `claim_win`/`claim_draw`, `seed_moves`/`reset_to`/`takeback`/`resign`, `RoomView` and the per-viewer `GameView.snapshot` |
| justchess/api.py | Controller + orchestration | `Services` (snapshots, `mutate`, `request_reply`/`ask_reply`/`apply_reply`), route groups `_add_room_routes`, `_add_saved_routes`, `_add_join_request_routes` (`/mode`), `_add_game_routes` (`/claim-win`, `/side`, `/rematch`), `_add_computer_routes` |
| justchess/db.py | Configuration + migration | `SCHEMA` (version 5, CHECKs on seats and rooms), `RUNTIME_SCHEMA` (additive tables, including `room_stand_ins`, `live_presence`, `saved_positions`, `room_origins`) |
| justchess/players.py | Service + repository | Player sessions, `attach` (seat ownership), `seat_id` (session authorizes a linked seat), `names` (nicknames in snapshots), `profile` (stand-in rooms listed as friend seats) |
| justchess/saved.py | Service | Saved positions, origins, `computer_slots`, `autoplay_on`, `take_over_side`, `reset_room` |
| static/js/view-model.js | Model (pure) | `claimsOf` (claim win only when the other slot is `abandoned`, never in computer mode), `statusOf` (away/last-seen wording), `playersOf`/`scoreOf` (the computer is always seat B), `savedOf`, `announcement` |
| static/js/screens/game.js | Static/presentation | `buildLevelDialog`, `buildPassAlongRow` ("Play the computer", "Wait for a friend instead"), the claim buttons, `buildComputerRow`, `buildSavedRow`, `buildTakeoverRow`, `render` |
| static/js/app.js | Controller (client) | Game screen deps (`onClaimWin`, `onPlayComputerWhileWaiting` -> `api.setMode(..., "computer", level)`), `openRoom`/`connectLive` (`onSeatMoved`), computer resume loop, watch loop |
| static/js/api.js | Utility (HTTP client) | One method per route; auto `player.attach` after seat answers |

The closest tests by name (located, not read): tests/core/test_stand_in.py, test_sides.py, test_takeover_api.py, test_rooms.py, test_live.py, test_saved_positions_api.py; tests/test_u4_computer_browser.py, test_takeover_browser.py, test_followups_browser.py.

