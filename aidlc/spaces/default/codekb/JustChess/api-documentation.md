# API Documentation

> Historical baseline retained from earlier scans. The Current footer sections below supersede conflicting identity/presentation statements. Outside-focus prose is preserved, not newly verified.

FastAPI serves the same application shell at /, /r/{code}, /learn, /learn/{lesson_id}, /learn/tactics/{theme} and /learn/endgames/{position_id}. Static assets use /static; /sw.js has root scope and no-cache delivery.

| Surface | Operations |
|---|---|
| /api/rooms | POST create friend/computer room; POST /summaries reads 1–50 code/token pairs |
| /api/rooms/{code} | GET snapshot, POST /join, /continue-link, /continue, /mode |
| /api/rooms/{code}/join-request | POST /answer and /status |
| /api/rooms/{code} game actions | POST /moves, /check-move, /claim-draw, /claim-win, /rematch |
| /api/rooms/{code} computer actions | POST /computer-move, /takeback, /resign, /hint |
| /ws/{code} | WebSocket hello with token/visibility, heartbeat, state and computer/takeback events |
| /api/engine | GET availability, path source, version and reason |
| /api/lessons | GET catalog (optional kind), GET /{id} |
| /api/position/move | POST fen and uci; returns legal resulting position and SAN |
| /api/puzzles | GET themes, /{theme} ids/ratings, /{theme}/{id} detail; POST /check and /hint |
| /api/endgames | GET categories, /{id} detail; POST /{id}/play with complete move history |
| /api/push | GET /key; POST /subscribe and /unsubscribe |

Seat tokens are capability credentials: JSON mutations carry token in the body; snapshot reads use X-Seat-Token; sockets identify in hello rather than URL. Public watchers receive restricted snapshots. Move requests use optimistic version checks; conflict responses can include current viewer state. Continue links exchange a short-lived single-use token and replace the old seat token. Join requests return 202 while pending; creator acceptance atomically assigns B and changes room mode.

Domain refusals use JSON detail with meaningful 400/403/404/409 statuses; framework validation can return 422. Rate limits return 429. Engine-dependent operations can return 503. Database errors map to fixed 500 text. Supplied origins are checked; default bodies are capped at 4 KiB, summaries at 8 KiB. No OpenAPI contract execution or live endpoint checks were performed during this scan.


## Focused identity contract findings

POST /api/rooms/{code}/continue-link accepts {token}; returns {continueToken, expiresIn:600}. POST /api/rooms/{code}/continue accepts {continueToken}; returns {code, token, slot, colour}. Invalid/expired/reused tokens are refused with 403. Redemption invalidates the previous seat token, clears the continue hash and deletes the old seat's push subscriptions; live clients receive seat-moved. The browser consumes #continue and immediately removes it from history.

Current snapshots expose result, endReason, slot, colour, per-slot seat presence/colour and room score; no player identifier or nickname is included. No profile/nickname/recovery endpoint, profanity filter or permanent identity bookmark was found by focused source search. Any new identity endpoints must be defined by requirements; this scan does not prescribe them.


## Current player client contract (footer scan)

createPlayerIdentity calls POST /api/player/create, /profile, /restore, /seats, /nickname and /regenerate with same-origin credentials and no-store requests. Authentication uses X-Player-Token; restore sends {recovery} in the JSON body. nickname sends {nickname}; successful responses replace the client profile. regenerate returns recovery and keeps this device's existing token. Client errors return {ok:false,message}; network errors preserve the current player.

The recovery URL is origin/#player=<43-character token>, distinct from public room invitations and old one-use seat transfer links. Existing footer anchor and copy button address the same private recovery URL. Their presentation can consolidate without changing its semantics. Server implementation/status codes were outside this focused scan.

## Saved-positions focus (2026-11-26)

- Player routes: `POST /api/player/{create|restore|profile|nickname|regenerate|seats}`, rate-limited, `X-Player-Token` header; an invalid session is 403.
- Computer room: `POST /api/rooms` with `{kind: "computer", level, colour}`; level must be in `computer.LEVELS` (beginner, casual, club, strong, maximum); 503 when the engine is unavailable. Game 1 starts already playing from the standard position.
- Endgames: `GET /api/endgames`, `GET /api/endgames/{id}` (fen, side, legalMoves, check, goal, hint), `POST /api/endgames/{id}/play` with `{moves}`; 503 when the engine is busy or down, 409 when the client left.
- No route stores or lists player positions yet. (Superseded: see "Saved positions routes" below.)

## Saved positions routes (verified 2026-12-06)

Every call carries `X-Player-Token`, is rate-limited and answers with `Cache-Control: no-store`. Another player's position answers 404.

| Route | Body | Answer |
|---|---|---|
| POST /api/positions | `{code, token}` (the seat token) | 201 position `{id, name, fen, colour, sideToMove, opponent, plies, createdAt}`; 403 not seated; 409 not playing or 20 already saved from this game |
| GET /api/positions | none | `{positions, perGameLimit}`, newest first |
| PATCH /api/positions/{id} | `{name}` (1-60 characters) | the position |
| DELETE /api/positions/{id} | none | `{deleted}` |
| POST /api/positions/{id}/start | `{kind: computer\|friend\|watch, level?, colour}` | 201 `{code, token, slot: "A", colour, computer}`; 503 without an engine (except friend) |
| POST /api/rooms/{code}/reset-position | `{token, version}` | the snapshot; 409 online room, no origin, or computer still thinking |
| POST /api/rooms/{code}/take-over-side | `{token, colour}` | the snapshot; seat A only, watch rooms only |
| POST /api/rooms/{code}/best-line | `{token}` | `{line: [SAN, at most 5], version}`; 409 without an origin; 503 busy |

## Seat, mode and claim contracts (2026-12-06 focused scan)

- **POST /api/rooms/{code}/join** `{token?}`: a matching token rejoins (`created: false`). A pass-along room answers with a join request (202). A stand-in room hands the computer's seat B to the joiner with a **new** token. A lobby computer room refuses with 409 "This room plays the computer", and a full room with 409 "This game already has two players". A created seat starts a waiting game, counts the current game and alerts seat A. The answer is `{code, token, slot, colour}`.
- **POST /api/rooms/{code}/mode** `{token, mode: waiting|pass_along|computer, level?}`: seat A only (403 "Only the creator can do this"). It answers 409 "A friend has already joined" in an online room or when seat B is a person, 409 "This room plays the computer" in a lobby computer room, 409 "Switch back to waiting for a friend first" for pass-along to computer, and 503 when computer mode is chosen and the engine is unavailable (the change rolls back). The answer is seat A's snapshot.
- **POST /api/rooms/{code}/claim-win** `{token}`: 409 "Not available against the computer" in computer mode, 409 "Your opponent hasn't been away long enough" unless the opponent is `abandoned`, 409 when the game is not playing. It ends the game with reason `abandoned`, counts it if counted, alerts the opponent and answers the claimant's snapshot.
- **POST /api/rooms/{code}/side** `{token, colour}`: seat A only. In computer mode it is allowed at any time while playing (uncounted after the first move). Otherwise only before a friend joins and before any move.
- **POST /api/rooms/{code}/rematch** `{token, colour?}`: in computer mode it starts the next game at once (uncounted in a stand-in room). In pass-along, seat A plays again alone. Otherwise both seats must ask.
- **POST /api/rooms/{code}/computer-move** `{token}` asks for the computer's reply when it is due. **takeback**, **resign** and **hint** `{token, version}` work only in computer mode.

**Snapshot fields used by this area** (games.py `GameView.snapshot` plus api.py): `seats.{A,B}.{presence, colour, lastSeenSeconds, nickname}`, `score {A, B, draws}` (keyed by slot), `rematch`, `slot`, `colour`, `mode`, `computerLevel`, `computer {state, queuePosition, reason, level, available, message?}` (computer mode only), `standIn`, `canSwitchSides` (seat A only), `counted`, `joinRequest`, `origin`, `endReason` (`abandoned` after a claimed win). Presence values: `empty | connected | away | abandoned | computer`.

**Live socket** `/ws/{code}`: the hello carries the token. The server sends `state` (the per-slot snapshot), `computer` (queue progress), `takeback` and `seat-moved` (the socket is now a watcher).

