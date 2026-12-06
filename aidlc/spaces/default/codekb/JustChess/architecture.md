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

## Saved positions as built (2026-12-06 focused scan)

justchess/saved.py stores a position as its UCI move list in the runtime table `saved_positions`, owned by `players.player_id`. Starting a game from one creates a room and seeds its first game with `games.seed_moves`, so the history stays intact. It also records the origin in `room_origins` (name, moves, `autoplay`). `saved.computer_slots` decides which seats the computer plays: B in any computer-mode room, and also A in a watch room (`autoplay` on), but only when explicitly asked through `computer-move`. Later games in the room are seeded again (`saved.seed_new_game`), `reset_room` truncates back to the seed, and `take_over_side` ends autoplay. The snapshot carries `origin` (`{name, plies, autoplay, canReset}`).

## Seats, presence, claim win and the stand-in (2026-12-06 focused scan)

**Seats.** Each room has at most two `seats` rows, A and B (`UNIQUE (room_code, slot)`). A person's seat holds the SHA-256 of its token (`token_hash`, UNIQUE). The computer's seat has `is_computer = 1` and no hash, and the schema allows the computer only in seat B: `CHECK ((is_computer = 1) = (token_hash IS NULL))` and `CHECK (is_computer = 0 OR slot = 'B')`. `rooms.find_seat` matches the presented token against every seat in constant time. Failing that, it treats the token as a player session and follows `seats.player_id` (players.seat_id). The player identity can therefore also authorize a seat.

**Modes.** `rooms.mode` is `waiting`, `pass_along`, `online` or `computer`, and `computer_level` is set only in computer mode (CHECK). A friend room starts `waiting`. A join that takes seat B turns it `online`. A lobby computer room is `computer` with the computer in seat B. A *stand-in* room is a friend room in `computer` mode that is marked in the runtime table `room_stand_ins`.

**Presence.** `rooms.seat_presence` gives each slot one of `empty`, `computer`, `connected`, `away` or `abandoned`. "Connected" means a live socket is open for the slot. In serverless/PostgreSQL deployments that comes from the `live_presence` table through the coordination layer. "Abandoned" means not connected and `last_seen_at` older than `gameplay.abandon_after` (`rooms.claim_win_away_hours` x 3600; 24 h by default). The snapshot also carries `lastSeenSeconds`, rounded to whole minutes, for each person's seat.

**Claim win.** `POST /claim-win` refuses computer-mode rooms (409 "Not available against the computer"). It computes the opponent's presence under the room lock and ends the game `abandoned` in the claimant's favour only when that presence is `abandoned`. The result counts when `games.counted` is set. The client shows the button only while the game plays, the viewer holds a seat and the other slot is `abandoned` (view-model.js `claimsOf`). It never shows in computer mode.

**Stand-in.** `rooms.set_mode(..., "computer", level)` is allowed only for seat A, only while the room is `waiting` and seat B does not exist. It inserts the computer's seat B, marks `room_stand_ins`, and either starts a waiting game uncounted or keeps the current position. `set_mode(..., "waiting")` removes the computer seat again. `join_room` on a stand-in room calls `_take_over_computer_seat`: seat B gets a **fresh** token, the room turns `online`, the mark goes, and the version goes up so that an engine reply still in flight is thrown away. The join route then counts the current game (`games.mark_counted`). Rematches in a stand-in room are uncounted.

**Other seat movements.** `switch_side` lets seat A take the other colour: before a friend joins, only before the first move; in computer mode, at any time while playing (uncounted after the first move). A takeover request lets a watcher of an online room take a seat. Its `_hand_over_seat` moves a token hash into a seat and clears the continue link and the player link, and the displaced devices get `seat-moved`. A continue link moves a seat to a new device.

**Computer moves.** After a commit, `Services.request_reply` (serverless: a work-claim lease, waiting in the request) or `ask_reply` (long-running: a background task) submits the position to the single engine. That happens only when the room is in computer mode, the game is playing, the side to move is in `saved.computer_slots` and no reply is already in flight. `apply_reply` re-checks mode, game id, version, turn and legality under the room lock before it plays the move as that slot.

**Live updates.** Every mutation runs in `Services.mutate` (room asyncio lock, one transaction, PostgreSQL advisory lock, and `pg_notify` for other instances), then `hub.broadcast` sends each socket the snapshot for its slot. The hub binds `Connection.slot` at the socket's hello. `broadcast_local` demotes a socket only when its credential no longer matches any seat; it never moves a socket from one slot to the other.

```mermaid
sequenceDiagram
  participant P as Remaining player (browser)
  participant API as FastAPI
  participant Rooms as rooms.py
  participant Games as games.py
  participant Hub as Live hub
  participant Eng as Engine
  participant F as Friend (game link)
  P->>API: POST /claim-win {token}
  API->>Rooms: authorize_seat, seat_presence(opponent)
  alt opponent abandoned and room not computer
    API->>Games: claim_win -> finished, abandoned
    API->>Rooms: record_result (if counted)
  else
    API-->>P: 409 (not away long enough / computer room)
  end
  API->>Hub: broadcast per-slot snapshots
  Note over P,Eng: Existing stand-in (waiting rooms only)
  P->>API: POST /mode {mode: computer, level}
  API->>Rooms: set_mode -> computer seat B, room_stand_ins, game uncounted
  API->>Hub: broadcast
  API->>Eng: request_reply when seat B is to move
  Eng-->>API: move
  API->>Games: apply_reply (revalidated under lock)
  F->>API: POST /join {token?}
  API->>Rooms: join_room -> _take_over_computer_seat (fresh token, online)
  API->>Games: mark_playing, mark_counted
  API->>Hub: broadcast ("Your friend took over from the computer.")
```

Text fallback: claim win checks the opponent's presence and ends the game as abandoned when it is old enough, but never in a computer room. The existing stand-in is started by seat A of a waiting room through /mode; the computer then plays seat B through the engine queue, and a later join hands seat B to whoever opens the link with a fresh token, turns the room online and counts the game. Each step broadcasts per-slot snapshots.

```mermaid
flowchart TD
  W[waiting] -->|join takes B| O[online]
  W -->|seat A: pass-along| PA[pass_along]
  PA -->|seat A: wait| W
  PA -->|accepted join request| O
  W -->|seat A: computer stand-in| SI[computer + room_stand_ins]
  SI -->|seat A: wait| W
  SI -->|join: fresh token to B| O
  L[lobby computer room] -->|no transitions| L
  O -->|takeover request answered| O
```

Text fallback: rooms move from waiting to online, pass-along or the stand-in, and from the stand-in back to waiting or on to online through a join. Online has no transition back to computer today, which is the gap issue #2 fills. Lobby computer rooms never change mode.

