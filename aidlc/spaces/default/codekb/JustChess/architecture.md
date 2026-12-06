# Architecture

> Historical baseline retained from earlier scans. The Current footer sections below supersede conflicting identity/presentation statements. Outside-focus prose is preserved, not newly verified.

FastAPI serves a Jinja2 shell, static ES modules, JSON endpoints and a room WebSocket. Domain modules receive caller-owned database connections. Database provides short-lived SQLite or PostgreSQL connections and explicit write transactions; API Services serialize mutations with per-room asyncio locks, commit, then broadcast viewer-specific snapshots. Move history is authoritative; cached FEN accelerates snapshots.

One UCI engine process handles FIFO work. Computer replies are computed outside room locks and committed only after game/version/turn revalidation. Notification delivery and housekeeping are background work. Lessons refresh from validated files; puzzle and endgame catalogs load at startup. Training attempts are stateless server requests except browser storage.

## Interaction Diagrams

```mermaid
flowchart LR
  Browser --> API[FastAPI services]
  API --> Domain[Rooms and games]
  Domain --> DB[SQLite or PostgreSQL]
  API --> Hub[WebSocket hub]
  Hub --> Browser
  API --> Engine[UCI coordinator]
  API --> Push[Web push service]
```

Text fallback: browser requests enter FastAPI, domain operations transact through Database, and committed state is broadcast through the live hub. Engine work and push delivery run separately.

## Deployment and boundaries

Serve with one Uvicorn worker behind an HTTPS reverse proxy. Locks, socket presence, rate limits, decline memory and engine coordination are process-local; PostgreSQL alone does not enable multiple workers. Synchronous database operations currently run within async request paths. External services are optional Stockfish downloads and web-push providers; no runtime analytics or hosted chess service is required.


## Focused identity and presentation seams

Seat authority is scoped to room plus slot; no player table or cross-room principal exists. Browser storage holds plain seat tokens, while rooms.py stores hashes. A nickname must remain presentation data rather than replace seat authorization. Durable recovery needs an explicit lifetime, revocation, multi-device and seat-association policy, separate from the existing rotating continue token. User clarification: the app is not live; database deletion/recreation is permitted and backward compatibility is not required. No database was touched during this scan.

Selection state lives in interaction.js; board.js toggles is-selected on the square. Growth can extend board.css while avoiding transforms that interfere with Web Animations move/capture effects. Existing win-sequence owns cancellation, reduced motion and finished-on-load suppression; view-model.js owns viewer-relative labels and winner colour. Extend these seams rather than infer winners from board orientation.

```mermaid
sequenceDiagram
  participant Browser
  participant API
  participant Rooms
  participant DB
  Browser->>API: POST continue-link with seat token
  API->>Rooms: Authorize seat and issue token
  Rooms->>DB: Store token hash and expiry
  API-->>Browser: Single-use link token
  Browser->>API: Redeem on another device
  API->>Rooms: Rotate seat token
  Rooms->>DB: Clear continue token
  API-->>Browser: New seat credential
```

Text fallback: existing continue links authorize a current room seat, store a short-lived hash, then rotate the seat credential on redemption and downgrade the old device to a watcher. This flow cannot supply permanent identity recovery unchanged.


## Current footer architecture

mountPlayerFooter in player-identity.js binds template controls to createPlayerIdentity. Player operations use POST /api/player/{action}; onChange triggers footer render. render currently avoids overwriting a focused nickname field, but tracks no edit/saved/pending state. Regeneration calls win.confirm before an asynchronous request. Clipboard failure focuses the recovery anchor.

The share controller uses native dialog.showModal with labelled content, background inertness, Tab wrapping, Escape/backdrop dismissal and trigger focus restoration. The custom blunder alertdialog instead captures keyboard/focus and defaults to cancellation. These are existing modal precedents; the footer can adopt a small purpose-specific confirmation without importing game-specific snapshot behavior.

```mermaid
sequenceDiagram
  participant Footer
  participant PlayerClient
  participant API
  Footer->>PlayerClient: nickname(value)
  PlayerClient->>API: POST nickname with player header
  API-->>PlayerClient: profile or validation error
  PlayerClient-->>Footer: onChange and operation answer
  Footer->>Footer: render nickname and status
```

Text fallback: footer submits through the player client, receives an authoritative profile or error, then renders profile state and operation feedback. New saved/edit UI should transition only after successful submission.

## Saved-positions seams (2026-11-26 focused scan)

- **Rules state is replayed, not stored.** `games.replay_board` rebuilds every board from the standard start by replaying the stored UCI moves; `games.fen` is only a display cache (justchess/games.py docstring and `replay_board`). Rooms cannot start from a custom FEN. A position saved from a game is therefore fully described by its move list, and a room can be seeded by inserting those moves before play.
- **Stateless position play exists.** The endgame trainer plays any FEN against the computer without a room: the client sends the whole move list to `POST /api/endgames/{id}/play`; the server replays from the position FEN, judges it, and asks the shared Engine queue for a reply (`_defender_reply`, with busy refusal and wait limit).
- **Per-player data.** `players.authenticate(conn, X-Player-Token)` resolves `player_id`; seats link to it. No other per-player table exists.
- **Schema rule.** A `SCHEMA_VERSION` bump discards older SQLite data and PostgreSQL refuses unsupported versions. New persistent tables go in `RUNTIME_SCHEMA` (`CREATE TABLE IF NOT EXISTS`, created for both backends by `_prepare_runtime`).
- **Training hub.** Tabs come from a registry (`hub-tabs.js`, ids limited by `TAB_IDS`); a tab supplies `load()` returning rows that each have one action button.

```mermaid
sequenceDiagram
  participant Trainer as Endgame trainer (browser)
  participant API as FastAPI /api/endgames
  participant Engine as Engine queue (Stockfish)
  Trainer->>API: POST /{id}/play {moves}
  API->>API: replay FEN + moves, judge
  API->>Engine: submit(board, skill, think)
  Engine-->>API: reply move
  API-->>Trainer: verdict, reply, fen, legalMoves
```

Text fallback: the trainer posts the full move list; the server replays it from the position, judges the result, asks the engine for the defender's reply when play continues, and returns the verdict, reply and new legal moves.

