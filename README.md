# JustChess

**Play. Learn. Improve.** Anonymous two-player chess with room codes and interactive opening lessons.

Built with FastAPI, lightweight JavaScript, WebSockets, SQLite or PostgreSQL and python-chess, with Stockfish for games against the computer. No accounts, subscriptions or matchmaking.

## Getting started (uv)

Install [uv](https://docs.astral.sh/uv/getting-started/installation/), then:

```bash
git clone https://github.com/optio/JustChess.git
cd JustChess
uv sync
uv run uvicorn app:app --reload
```

Open http://localhost:8000 and play:

1. Press **Start a game**. The address changes to `/r/K7Q2PX` (your room code) and the game waits for your opponent. You get White or Black at random; until a friend joins and before the first move, the **Switch colour** link after the players line ("You (Alice) play White · Opponent (Bob) plays Black") switches sides (`rooms.creator_colour` in gameplay.yaml, or `JUSTCHESS_CREATOR_COLOUR`, can fix the colour instead).
2. Press **Share** in the top bar to send the invite link. A dialog opens over the game with **Copy link**, links for Email, WhatsApp, Telegram and SMS, **More…** (your device's share sheet, where there is one) and a QR code a friend can scan from your screen; Escape, Close or a click outside closes it. Your friend opens the link, or types the code under "Have a room code?", and takes the other seat. To try it alone, open the link in a private window or another browser.
3. Tap a piece to see its legal moves, then tap a target. The status line says whose move it is; the scoresheet records the game.
4. When the game ends, the overlay names the result. **Play again** starts the next game in the same room once both players have pressed it, with the colours swapped. The room score follows each player, not each colour.

Your seat is remembered in this browser, so a reload or a closed tab brings you back to it. To move your seat to another device, open **Game settings** and use **Get a private continue link** (it works once, for 10 minutes; don't share it). A third visitor watches the game read-only.

Use `uv sync --dev` to install development dependencies and `uv run pytest` to run the tests (`uv run pytest tests/core` for the game backend only). The tests use temporary databases and never open `justchess.sqlite3`. Run `uv lock` and commit the generated `uv.lock` to pin resolved dependencies for reproducible installs.

`tests/test_game_screen.py` includes a two-player run in headless Chromium (Fool's mate, the overlay and a rematch), a background-tab notification run, and an opening lesson run (walkthrough, an off-line move, the arrow, the trainer's replies and the lessons drawer) against its own server on a free port; `tests/test_u5_trainer_browser.py` checks the hub's keyboard tabs, the Tactics list and solving a fixture puzzle; `tests/test_u1_polish_browser.py` checks the board fit at seven screen sizes, the capture animation and the share dialog the same way; `tests/test_u4_computer_browser.py` plays a short game against the computer (with a fake engine). The engine tests use a small fake UCI engine (`tests/fakes/fake_uci.py`); `tests/test_engine_real.py` also runs the installed Stockfish (and checks a Maximum reply comes within 3 s) and is skipped when there is none. They are skipped, with the reason, when no Chromium is installed; set `JUSTCHESS_CHROMIUM` to choose a browser binary.

## Configuration

Settings can go in a `.env` file at the project root, which is ignored by git. Copy `.env.example` to start. `uv run fastapi dev` and `uvicorn app:app` load it at start-up. A variable already set in your shell wins over the file.

| Variable | Default | Purpose |
|---|---|---|
| `JUSTCHESS_DB` | `justchess.sqlite3` in the working directory | Path of the SQLite database file. |
| `DATABASE_URL` | unset | PostgreSQL connection URL; takes precedence over `JUSTCHESS_DB` when nonempty. |
| `JUSTCHESS_ORIGIN` | the request's own `Host` (scheme from `X-Forwarded-Proto` when present) | The app's public origin, such as `https://chess.example.com`. POST requests and WebSocket connections whose `Origin` header differs are refused. Set it when running behind a proxy that rewrites `Host`. |
| `JUSTCHESS_LESSONS_DIR` | `lessons/` next to `app.py` | Folder of opening lesson files; see [Opening lessons](#opening-lessons). |
| `JUSTCHESS_PUZZLES_DIR` | `puzzles/` next to `app.py` | Folder of the curated tactics puzzles, read once at start-up; see [Tactics puzzles](#tactics-puzzles). |
| `STOCKFISH_PATH`, `STOCKFISH_AUTO_INSTALL` | see [Stockfish](#stockfish) | Engine discovery. |
| `JUSTCHESS_GAMEPLAY_FILE` | `gameplay.yaml` next to `app.py` | Another gameplay settings file; see [Tuning gameplay](#tuning-gameplay). |
| `JUSTCHESS_VAPID_KEY_FILE`, `JUSTCHESS_VAPID_PRIVATE_KEY`, `JUSTCHESS_VAPID_SUBJECT`, `JUSTCHESS_PUSH_HOSTS` | push off | Web Push keys and allowed push services; see [Notifications](#notifications). |
| `JUSTCHESS_TRUSTED_PROXIES` | empty (no proxy trusted) | Comma-separated IP addresses or CIDR networks of reverse proxies on another host. Only when the connecting address is one of them do the per-address rate limits (join requests, and the computer's routes, see [Play the computer](#play-the-computer)) read `X-Forwarded-For`, taking the rightmost entry that is not a listed proxy. Invalid entries are logged and ignored. See [Client address behind a proxy](#client-address-behind-a-proxy). |

**Client address behind a proxy.** The join-request rate limit (5 requests a minute per client address, see [Pass-along and join requests](#pass-along-and-join-requests)) uses the address Uvicorn reports for the connection. Uvicorn already replaces it with the `X-Forwarded-For` address when the connection comes from an address in its own `--forwarded-allow-ips` setting (`127.0.0.1` by default, also read from `FORWARDED_ALLOW_IPS`), and needs `--proxy-headers` (on by default). So:

- **A proxy on the same machine** (Caddy or nginx on `127.0.0.1`): nothing to set; Uvicorn's default already trusts it.
- **A proxy on another host**: either start Uvicorn with `--forwarded-allow-ips <proxy address>`, which changes the client address for the whole app, or set `JUSTCHESS_TRUSTED_PROXIES` to that address, which JustChess applies to the rate limit only. Use one of the two, not both.
- **Behind a proxy with neither set**, every visitor shares the proxy's address, and so its limit.

Never list an address that untrusted clients can connect from: whoever connects from a listed address can choose the address the limit sees.

**SQLite runs one process.** Use one Uvicorn worker for SQLite. PostgreSQL shares room transaction locks, live events, expiring presence, rate caps and join-decline cooldowns across instances. Each instance still owns its sockets and its bounded Stockfish queue.

**SQLite database upgrades.** The current schema version is 5, adding anonymous player profiles, sessions and seat ownership. The first start with an older database moves it to `justchess.sqlite3.old` (replacing any earlier `.old`) and starts with a fresh, empty one: nothing is migrated, so earlier rooms, scores and profiles are not carried over. This reset is intentional while the app is not live. The same happens to unmarked or non-SQLite files. A version-5 file is kept as it is. A newer version refuses startup and is left unchanged; a failed rename stops startup. Rooms idle for 30 days are deleted at startup and then hourly, with their push subscriptions, alert records and join requests.

**Optional PostgreSQL.** Set `DATABASE_URL=postgresql://user:password@host:5432/justchess` in `.env` (the `postgres://` spelling is also accepted). Shell variables override `.env`. A nonempty URL selects PostgreSQL ahead of `JUSTCHESS_DB`; an unset or empty URL keeps SQLite. Invalid URLs, missing drivers, connection and schema/permission errors stop startup with credential-safe diagnostics; they never redirect writes to SQLite. Install the locked psycopg dependency with `uv sync --frozen`.

Create the PostgreSQL database and grant its role access to an empty schema with permission to create tables/indexes and use identity sequences. The app creates schema version 5 transactionally on first startup and retains it on subsequent starts. Auxiliary coordination/outbox tables are added non-destructively to existing version-5 schemas. Unsupported schema versions and unversioned occupied schemas are refused unchanged. No older PostgreSQL migration is provided; the app never automatically drops external tables. Switching backends selects independent databases.

### Vercel Hobby

`vercel.json` selects the FastAPI preset, installs runtime dependencies with `uv sync --frozen --no-dev`, and runs `prepare_vercel_stockfish.py` during the Vercel build. The build downloads Stockfish 19 for the Vercel function's default `x86_64` architecture, verifies the pinned SHA-256 checksum, and bundles the executable into the function alongside templates/static/training content. It also includes Stockfish's GPLv3 license and a pointer to the corresponding source release. At runtime the app uses this read-only bundled binary, so startup does not fetch Stockfish. A checksum-verified `/tmp` download remains as a fallback if the matching bundled binary is absent. `.vercelignore` excludes secrets, databases, locally downloaded engines, tests and framework records; `.vercel-stockfish/` is generated during deployment and is git-ignored. Set `DATABASE_URL` to a **direct, non-pooled** Neon URL, preserve `JUSTCHESS_VAPID_PRIVATE_KEY`, and set a random `CRON_SECRET` privately in the selected Vercel environments. Cold download failures in the fallback leave computer features unavailable with the existing useful error.

[Vercel supports FastAPI WebSockets with Fluid Compute on all plans](https://vercel.com/docs/functions/websockets). The sockets of a room on one server instance share one PostgreSQL LISTEN connection; budget Neon connection capacity accordingly. Room changes emit only a room identifier and the sending instance's random id through transactional NOTIFY, once per change; an instance skips its own events. Listener reconnection and browser reconnection resync authoritative state; function duration limits can disconnect sockets. Shared presence expires after 10 seconds and suppresses push only while visible and fresh within 6 seconds. PostgreSQL rate caps use shared fixed windows; SQLite retains its local sliding windows.

Neon bills the time the database is awake, and an open page keeps it awake. So a page nobody uses goes to rest: a game page disconnects after 1 minute in the background or 5 minutes without use and without a new move (`hidden_pause_seconds` and `idle_pause_seconds` in `gameplay.yaml`), shows "Paused", and connects again when it is shown or used, or when a push message arrives while it is visible. The lobby stops refreshing "Your games" after the same 5 minutes. A pass-along game uses no socket at all, unless its link was shared from that tab or somebody is asking to join; otherwise a join request shows with the next move, or when the page is opened or shown again after a minute.

A player who comes back to a game with a friend after such a rest, or opens it again, without notifications is reminded to turn them on ("Turn on" or "Not now"); a browser that blocks them gets an explanation instead. Browsers without web notifications, such as an iPhone tab that is not on the Home Screen, show no reminder.

On Vercel, a computer reply finishes within its triggering request, with a 30-second await limit. Durable 60-second game/version leases prevent duplicate searches across instances and permit retry after interruption; SQL room locks and version checks discard stale results. Hints and trainer defender moves already await their bounded engine work. Queues and hint-in-flight indicators remain local to an instance; database version validation protects durable game state. The serverless lifespan starts no autonomous housekeeping loop.

Game actions durably enqueue the intended recipient's push, then attempt delivery within the ASGI invocation, including when that recipient has no open tab. Pending jobs survive interruption; endpoint acknowledgements avoid replaying known successes, leases prevent concurrent ownership, obsolete turn alerts coalesce, and retries recheck the current game/recipient. Jobs attempt at most five times; failures remain recorded. Initial sends have a 25-second budget, a 3-second endpoint timeout and 300-second push TTL. A crash during remote acceptance can cause an at-least-once resend; stable tags replace the same alert on devices.

The protected `/api/cron/maintenance` endpoint accepts only `Authorization: Bearer <CRON_SECRET>`. A daily 03:17 UTC cron drains at most two global jobs with a 25-second budget and deletes at most 20 idle rooms. Daily execution is an eventual safety net: it cannot guarantee prompt retry while nobody uses the app. Turn alerts older than five minutes and obsolete game events are skipped, rather than replaying a backlog; game-end alerts expire after one hour. Vercel Production deploys from `main`; a Preview must be smoke-tested before release. Preview and Production sharing a database must never be used for destructive tests.

### Save your player and nickname

The app automatically creates an anonymous player; "Loading JustChess…" shows until it is ready. Your nickname sits in the top bar on every screen. Type an optional nickname and press the diskette button (it appears once you have typed a character) or Enter to save it; a saved name appears as text with a pencil to edit. Clearing and saving returns to the empty field. An unsaved draft stays intact when your profile refreshes. On a phone in a game, the field takes its own row only while you type in it. The player-link controls stay in the compact footer.

Use **Copy my unique player link** to copy your private recovery URL to another device. The **?** button explains the system and offers a selectable link plus **Bookmark my player**; this same dialog opens automatically if the clipboard is unavailable. Bookmark that private link itself, rather than the ordinary page address after recovery. It restores your nickname and up to 50 recent saved game seats; both devices can continue playing. Keep it private—anyone holding it can use your player and games. It has no expiry. **New link** opens a confirmation dialog before invalidating old bookmarks while leaving signed-in devices connected; save the replacement afterwards. Other devices with an older cached link can generate a replacement too. There is no email/password recovery, identity merging or cross-device training-progress sync.

Nicknames are optional and need not be unique: up to 24 characters, with letters, numbers, spaces and simple punctuation. Empty clears the name. A server-side local English vocabulary rejects profanity after case, Unicode and common simple-obfuscation normalization. Matching words rather than arbitrary substrings avoids rejecting names such as Cassidy or Scunthorpe; it cannot catch every possible abusive name. Nicknames are rendered as text and never authorize a seat.

Private player links put the secret in a URL fragment; it is redeemed in a request body and removed from the address bar. The server stores hashes of recovery and session secrets. The existing room-specific continue link still transfers a seat and detaches its previous player ownership; a player bookmark instead restores the same identity without transferring away the original device. Deleted/expired games cannot be restored.

Selected pieces retain their highlight and grow to 110% without changing square geometry. Winning players see a finite confetti burst and **You won!**; losing players see **You lost**, with the opponent's nickname and winning colour when available. Watchers, pass-along games and draws keep neutral results. Confetti is suppressed for reduced motion and when reopening finished games. Tune `client.selected_piece_percent`, `client.confetti_ms` and `rate_limits.player` in gameplay.yaml.

**PostgreSQL verification.** Use a dedicated disposable test database, never your application database. Set `JUSTCHESS_TEST_DATABASE_URL` to its PostgreSQL URL, then run `uv run --frozen pytest -q tests/test_postgres.py tests/test_envfile.py`. The test role must create/drop schemas; each integration test creates a unique schema and removes it afterward. Without this variable, PostgreSQL integration cases explicitly skip. The ordinary `DATABASE_URL` is cleared by the test suite to protect production data; explicit `create_app(db_path=...)` also overrides ambient database selection for isolated SQLite callers.

Request bodies are limited to 4 KB and WebSocket messages to 1 KB.

While you wait, the status names whose move it is and your opponent's nickname when they set one: "Waiting for Bob (Black) to move", else "Waiting for Black to move". When they are not connected, the line below adds a deliberately vague "last seen" ("Bob was last seen hours ago": a few minutes, more than 15 or 30 minutes, about an hour, hours, a day, days). The players line under the board names both sides when known ("You (Alice) play White · Opponent (Bob) plays Black"). A room you switched back to waiting (from pass-along or the computer) waits for a friend again: with no move made the game is waiting as before; otherwise the position is kept and nobody moves until the friend joins. In "Your games", a friend's game shows their nickname ("Bob · K7Q2PX") and a pass-along game shows "Pass-along · K7Q2PX".

The footer shows the running version (the short commit). It comes from `JUSTCHESS_VERSION`, else Vercel's `VERCEL_GIT_COMMIT_SHA`, else `build-version.txt` (written by the Vercel install command with `python -m justchess.version --write build-version.txt`), else `git rev-parse --short HEAD`, else "unknown". `/api/health` reports it too.

## Implemented

- Room codes and invite links (`/r/{code}`); anonymous per-room seat tokens kept in the browser's long-lived storage, sent only in request bodies or the `X-Seat-Token` header, never in a URL
- Legal move validation with python-chess, including castling, en passant and promotion; automatic ends and claimable draws (threefold repetition, 50-move rule)
- The game screen: tap-to-move board, status line, scoresheet, room score per player, claim buttons, live updates over a WebSocket with automatic reconnect, end-of-game overlay with the win sequence, rematch with colours swapped, and "continue on another device"
- Game-screen polish: every capture (yours too, and en passant) shrinks and fades the taken piece on its square in 260 ms (none with reduced motion), and a captured row under the status lists what each side has taken. The board fits the screen without scrolling: it is the smaller of the width and the height left after the top bar and status (at most 640 px on desktop, edge to edge on phones under 400 px, beside the panel on a phone held sideways), with squares of at least 44 px (36 px sideways); the content below it scrolls. The share dialog's QR code is drawn in the browser by `static/js/vendor/qrcode.js` (MIT, see `static/ASSETS.md`); nothing is sent to another site
- Focus mode: while a game is played, **Focus** under the board hides everything except the board, drawn as large as fits, in any kind of game. A join request, a refused move's message and the result still show. **✕** or Escape leaves it
- SQLite game persistence and the room scoreboard
- The last move, yours or your opponent's, stays marked in every kind of game: gold rings around both squares and a gold arrow between them, until the next move.
- Blunder warnings: before a move is sent, the server checks it (`POST /api/rooms/{code}/check-move`, python-chess only, no engine). If the move allows mate in one, or leaves a knight, bishop, rook or queen that can be taken for free, a tip next to the board says why and asks you to confirm ("Choose another move" or "Play … anyway"), while a red arrow on the board shows the danger: the piece that takes, or the move that mates and the king it hits. The board stays in view; tapping it takes the move back. In pass-along the same check runs on the device. Only problems the move itself creates are warned about, and nothing is said when every legal move has the same problem. Turn it off with **Warn me before blunders** in **Game settings** (on by default, kept per device). If the check cannot be made, the move goes ahead.
- The trainer hub at `/learn` (the lobby's **Train** button): tabs for Openings, Traps, Tactics and Defence with progress kept on this device (see [Trainer hub](#trainer-hub))
- The opening trainer at `/learn/{id}` and in the game's "Learn openings" drawer: lessons from YAML or JSON files, an animated walkthrough with a note for each move, and practice against scripted replies on either side, with hints, an arrow after 3 misses, and free play off the line (see [Opening lessons](#opening-lessons))
- Tactics puzzles at `/learn/tactics/{theme}`: 1,800 curated Lichess puzzles in six themes, checked on the server (see [Tactics puzzles](#tactics-puzzles))
- Pass-along while you wait: the creator can play both colours on one device until a friend asks to join, then accept or decline the request (see [Pass-along and join requests](#pass-along-and-join-requests))
- Notifications, one alert per event: when your opponent joins, moves, or the game ends. An open page shows a banner, a background tab gets a system notification, and a closed tab gets a Web Push notification once keys are set (see [Notifications](#notifications))
- Play the computer: five levels of Stockfish from the lobby, with take back, hints, resign and a score per level (see [Play the computer](#play-the-computer))

See the [product requirements](aidlc/spaces/default/intents/261111-requirements-review/inception/requirements-analysis/requirements.md) for the full product specification, feature acceptance criteria and roadmap. Items listed there are **not necessarily implemented**. Requirements now live in the AI-DLC records under `aidlc/`; the former `REQUIREMENTS.md` has been retired.

## Pass-along and join requests

**Play pass-along.** In pass-along the pieces of the player at the top of the board are drawn upside down, so two people can sit across the device from each other. While nobody has joined your room, the waiting screen offers, under "Or instead:", **Play pass-along**. The room switches to pass-along: the game starts and you move both colours on this device ("Pass-along: White to move"), handing it over after each move if you like. These are practice games: the room score changes only once a friend joins, and a game that ends in pass-along shows "Practice game over". **Play again** starts the next practice game at once, colours swapped. **Wait for a friend instead** switches back: with no move made the game waits again as before; otherwise the position is kept and nobody moves until a friend joins and continues from there. The mode is kept with the room, so it survives a reload. A computer room has no pass-along, and once a friend has joined it is gone for good.

**Play the computer.** The waiting screen also offers **Play the computer**. A dialog asks for the difficulty (Beginner to Maximum, Casual the first time; your last choice is remembered on this device), then the computer takes the free seat and the game starts at once with the usual Take back, Hint and Resign. Share stays in the top bar. A friend who opens the invite link then joins directly and takes over the computer's seat from the current position; you see "Your opponent has joined", and that game, if it is not over, counts for the room score from then on. Games against the stand-in computer, including any **Play again**, never count. Against the computer you can switch sides at any time with **Switch colour**: you take over the other colour in the current position (the computer moves if it is now its turn). **Wait for a friend instead** removes the computer and keeps the position. This needs the engine: without it the switch is refused with "The computer is not available right now".

**When your opponent left.** In an online game, once your opponent has been away for more than `rooms.claim_win_away_hours` (24 hours by default), **Play the computer instead** appears beside **Claim win (opponent left)**, for either player. The same difficulty dialog opens; then the computer plays your opponent's side from the current position, with the usual Take back, Hint, Resign and Switch colour. You always end up as the room's first player (your score, colour and notifications move with you, and your open pages keep working without a reload). That game no longer counts toward the room score, even after your friend comes back. Anyone who opens the game link takes that side back from the computer, your friend included: their "Your games" says "The computer is playing for you" with **Take your seat**, and opening the game tells them "The computer played for you while you were away." No notification is sent for the switch. **Stop the computer** removes it and keeps the position until someone takes the side. The route is `POST /api/rooms/{code}/replace-opponent` (`{token, level}`): 403 without a seat, 409 when the opponent is not gone long enough or the game is not an online game in progress, 503 (nothing changed) when the engine is unavailable.

**Pass-along without internet.** Pass-along is played on the device itself: moves, checks, blunder warnings, checkmate, draw claims and **Play again** need no connection. While there is none, the status says so and you just play on; the game is kept on the device (also through a reload) and sent to the server, move by move, when the connection is back. After one visit with internet the pages also open without it (the service worker keeps them), and the lobby then offers **Play pass-along**: a game that gets its room and code by itself once you are online. If the same game was meanwhile played on from another device, the server's game is shown, with a notice. Still needing internet: a room that waits for a friend (switch to pass-along before you leave), join requests, saving a position, switching sides, the computer, puzzles and lessons. Code: `static/js/local/`, `static/js/offline.js` and `static/sw.js`; `tests/js/fixtures/local-rules.json` (built by `scripts/build_local_rules_fixture.py`) checks that the device's rules equal the server's.

**Join requests.** In pass-along, opening the invite link does not take the free seat. It sends a join request, and the visitor sees "Waiting for the creator to accept. You'll play Black from the current position." (naming whichever colour is free). The creator gets a banner above the status, "Someone wants to join as Black. … Expires in 9:41.", with **Accept** and **Decline**, plus the usual notification ("Someone wants to join") when the page is in the background or closed; without notifications, the "Join request" pill in "Your games" shows it the next time you open the app.

- **Accept** gives the visitor the free seat from the current position; that game, if it is not over, now counts for the score. The visitor's page learns the answer within 3 seconds and opens the game.
- **Decline** tells the visitor "The creator declined. You can ask again later."; the same address cannot ask again in that room for 10 minutes.
- A request nobody answers lapses after **10 minutes** ("Nobody answered. Try again later."); the creator's banner hides itself when its countdown ends.
- Only one request can be pending per room: a second visitor sees "Someone else is already asking to join. Try again in a few minutes."
- One client address can send at most **5 join requests a minute** ("Too many requests. Try again shortly.", HTTP 429). Behind a reverse proxy see [Client address behind a proxy](#client-address-behind-a-proxy).

The visitor's page polls `POST /api/rooms/{code}/join-request/status` with its request token, which lives in the tab's session storage only. On acceptance that same token becomes the visitor's seat token (the server only ever stores its hash), so a refresh or a server restart loses nothing. The routes are `POST /api/rooms/{code}/mode` (`{token, mode: "pass_along" | "waiting" | "computer", level?}`; the computer stand-in starts from waiting only), `POST /api/rooms/{code}/join` (202 with a request token for a pass-along room), `POST /api/rooms/{code}/join-request/answer` (`{token, accept}`) and `.../join-request/status` (`{requestToken}`). Tokens travel only in request bodies and are never logged.

**Taking over a seat.** Someone who opens a game that already has two players (for example a friend who joined, then opened the link again in another browser) is told "You're watching" and can press **Ask to play**. Both players see a banner and either can answer: **Give them <opponent's colour> (replaces your opponent)**, **Give them <my colour>, I'll play <other colour>** (the colours of the game under way swap), **Give them <my colour>, I'll watch**, or **Decline**. The game continues from the same position; the seat that changes hands keeps its room score, and the device that lost it becomes a watcher. Route: `POST /api/rooms/{code}/takeover-request` (`{requestToken?}`, 202 with a request token), answered with `.../join-request/answer` `{token, accept, choice: "opponent" | "switch" | "watch"}`.

## Play the computer

Start a game and press **Play the computer** on the waiting screen (see [Pass-along and join requests](#pass-along-and-join-requests)); the lobby's former "Play the computer" panel is gone. Rooms made from that panel before still open from "Your games" and keep their per-level score; there, switching sides after the first move makes that game uncounted.

Each level is a Stockfish strength, a search depth limit, a think time and a chance of playing a random legal move instead of the engine's, so the easy levels make real mistakes. The shipped values (change them in [`gameplay.yaml`](#tuning-gameplay)):

| Level | Stockfish skill (0-20) | Depth limit | Think time per move | Random-move chance |
|---|---|---|---|---|
| Beginner | 0 | 1 | 0.05 s | 35 % |
| Casual | 2 | 3 | 0.1 s | 15 % |
| Club | 6 | 6 | 0.3 s | 5 % |
| Strong | 11 | 10 | 0.6 s | 0 |
| Maximum | 16 | none | 1 s | 0 |

The random move is chosen on the server with the operating system's random source.

- **Take back** removes your last move and the computer's reply, as often as you like, while the game is on (not while the computer is thinking).
- **Hint** draws an arrow for the best move at full strength (skill 20, 0.5 s of thought, never random), whatever the level; the next move or a takeback clears it.
- **Resign** asks first, in the page, and counts the game for the computer. Threefold repetition and the 50-move rule end a game against the computer automatically; there are no claim buttons.

**The engine queue.** One Stockfish process serves every room on the server (2 threads, 64 MB hash), one search at a time, in arrival order. While others are ahead the page says "Waiting for the computer… (2 ahead)", then "Computer is thinking…". At most 32 requests wait; beyond that the computer answers "The computer is busy, try again in a moment" and the page tries again (3 times, 5 s apart, then "The computer didn't answer." with **Try again**). Hints are refused once 16 requests wait, so replies keep their place, and each room can have one hint on its way. A search that runs 5 s past its think time counts as a crash.

**When the computer is unavailable.** The lobby says "Play the computer is unavailable" with the reason, and an open game says "The computer can't move right now: … You can still look through the game." You cannot move then (take back and resign still work). The reasons:

- "The computer is starting": the app has just started (or is still downloading Stockfish, see [Stockfish](#stockfish)); it clears by itself.
- "No chess engine is installed": no Stockfish was found or installed. Install one or set `STOCKFISH_PATH`, then restart the app.
- "The computer could not be started": the binary was found but would not run. Check it runs by hand, then restart the app.
- "The computer stopped working": the engine crashed twice. The first crash is restarted automatically (`engine.restarts` in `gameplay.yaml`); the second needs a person, so **restart the app** to bring the computer back. The app logs each crash.

**Limits per client address.** Creating a computer room: 10 a minute. Hints: 20 a minute. The page's "ask the computer to move" call (`computer-move`): 30 a minute. Beyond these the server answers HTTP 429 with `Retry-After: 60` and queues nothing. Your own moves are not limited, because each one waits for the computer's reply. Behind a reverse proxy on another host these limits use the same client address as the join-request limit, so `JUSTCHESS_TRUSTED_PROXIES` (or Uvicorn's `--forwarded-allow-ips`) applies to them too; see [Client address behind a proxy](#client-address-behind-a-proxy).

The numbers in this section are the shipped defaults; every one of them is in `gameplay.yaml`.

The routes: `POST /api/rooms` with `{kind: "computer", level, colour}`, `POST /api/rooms/{code}/computer-move` (`{token}`), `.../takeback`, `.../hint` and `.../resign` (`{token, version}`), and `.../rematch` with an optional `colour`. Every snapshot of a computer room carries `computer: {state, queuePosition, reason, level, available}`, and the room's socket gets `{type: "computer", state, queuePosition}` as the reply moves up the queue. Only positions replayed from the stored moves reach the engine, and tokens are never logged.

## Tuning gameplay

Gameplay numbers live in [`gameplay.yaml`](gameplay.yaml) at the project root, with a comment on every key: the computer levels (skill, depth limit, think time, random-move chance) and hint strength, the engine queue (its cap, the hint refusal threshold, the overrun grace, the restart count, the retry wait), the per-address limits (computer rooms, hints, computer-move, join requests), the join-request lifetime and decline block, the away time before a win can be claimed, the idle-room deletion age, the blunder-check time budget, the page's own timings (capture animation, "Your games" refresh, the computer retries, the join-request poll, when an unused page goes to rest), which the server hands to the page with the app shell, and the endgame trainer (`endgames`: the defender's skill and think time, the 30-move hold target, the 300 half-move attempt cap, the per-address limit, the queue level at which endgame moves are refused, and the 30 s wait limit).

- The file is read once at start-up: **restart the app** after editing it.
- A key you leave out keeps its default, so a short file with only your changes works too. Point `JUSTCHESS_GAMEPLAY_FILE` at it to keep `gameplay.yaml` as shipped.
- A typo, a wrong type or a value out of range stops start-up with an error naming the key, for example `gameplay.yaml: computer.levels.beginner.skill must be an integer from 0 to 20 (got 25)`.
- Without a `gameplay.yaml` the built-in defaults (the same values) are used, and the log says so. A file named by `JUSTCHESS_GAMEPLAY_FILE` must exist.

Protocol and security limits (token sizes, request and message sizes, socket timeouts) are not in the file on purpose.

## Notifications

Turn on **Notifications** in **Game settings**. The browser asks for permission only then, and turning the switch off stops every system notification on that device. You get one alert per event: "Your opponent has joined", "Your move" (with the move), or "Game over" with the reason. The game's final move gives only the "Game over" alert.

- **Page open and visible:** a banner under the status line.
- **Page in a background tab:** a system notification shown by the service worker (`/sw.js`). This works without push keys, but only until the page goes to rest after a minute in the background (`hidden_pause_seconds`); from then on Web Push tells you.
- **Tab closed:** a Web Push notification, when the server has VAPID keys. Push and the background-tab notification share one tag per room and event, so you never see the same alert twice.

**Push keys (VAPID).** Push stays off, with one warning line at startup, until a key is set. The key must never be in the repository. Generate one outside the project folder:

```bash
uv run python -m justchess.vapid generate ~/.config/justchess/vapid.pem
echo "JUSTCHESS_VAPID_KEY_FILE=$HOME/.config/justchess/vapid.pem" >> .env   # or export it in your shell
```

The generator writes the file with mode 0600 and refuses any path inside the project (symlinks are resolved). The app refuses a key file inside the project for the same reason. Instead of a file, `JUSTCHESS_VAPID_PRIVATE_KEY` can hold a PEM key or a raw base64url 32-byte P-256 key. `JUSTCHESS_VAPID_SUBJECT` sets the contact sent to push services (a `mailto:` or `https:` URL; default `mailto:admin@localhost`). Changing the key makes existing subscriptions fail; they are deleted when the push service reports the mismatch, and browsers subscribe again the next time the setting is on.

**Allowed push services.** Subscriptions are accepted only for `https` endpoints on port 443 at `fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`, `web.push.apple.com` and `*.push.apple.com`. Add more with `JUSTCHESS_PUSH_HOSTS` (comma-separated host names; `*.domain` matches subdomains). Redirects from a push service are never followed, and endpoints are never logged (only their host).

**HTTPS (open decision).** Browsers allow service workers and push only on `https` or on `localhost`. In P1, push is verified on `localhost` (`uv run uvicorn app:app --reload`, then open `http://localhost:8000`). Anywhere else needs HTTPS, and how to host it is still open. The options are a reverse proxy with a certificate (for example Caddy or nginx with Let's Encrypt, setting `JUSTCHESS_ORIGIN`), or a tunnel that serves HTTPS (for example Cloudflare Tunnel or Tailscale Funnel).

**Manual check.** A real push needs a browser and a push service, so it is not part of the automated tests. With keys set, open a room on `localhost` in Chromium as both players, turn Notifications on as one of them, close that tab, and play a move as the other. A "Your move" notification should appear.

## Trainer hub

Press **Train** in the lobby, or open `/learn`. The hub has one tab per group: **Openings**, **Traps**, **Endgames**, **Tactics**, **Defence** and **Saved** (Endgames and Saved are registered by the app through `registerTab` in `static/js/training/hub-tabs.js`). The tabs are an ARIA tablist: Left and Right move between them, Home and End jump to the first and last, and the selected tab is remembered on the device. Each tab shows `<done>/<total>`, and each row has a title, a subtitle, a **Done** mark and one button (**Learn** for a lesson, **Solve** for a puzzle theme, **Play** for an endgame position).

Progress is kept per device in the browser (`localStorage`, key `justchess.trainer.v1`): a lesson counts as done when its practice reaches "Line complete" (also when the arrow was shown), and a puzzle when it is solved without **Show solution**. Nothing is sent to the server. When storage is blocked, no progress is shown and everything else works.

## Saved positions

In any game being played (against the computer, pass-along or with a friend online), a seated player can press **Save position** to keep the board for training. The notice links to **Training → Saved** (`/learn/saved`). Saved positions belong to your anonymous player, so they follow you to every device restored with your private player link. You can save up to 20 positions from one game; there is no overall limit.

Each saved position gets a name such as "Move 14, White to move, vs Tomek, 26 Nov". In the Saved tab, every row offers:

- **Watch the computer**: the computer plays both sides at the level you pick, one move every 3 seconds. **Pause** stops it, **Step** plays one move while paused, and the computer's best line (up to 5 moves) is shown for the current position. **Take over White** or **Take over Black** lets you play that side against the computer from there. A friend who opens the game's link takes the computer's side, as in any game where the computer stands in.
- **Play the computer**: a normal computer game (level and colour of your choice; the colour you had when saving is preselected and marked recommended). It shows in Your games as "From saved: …". **Back to the saved position** (after a confirm) undoes every move since, and takeback stops at the saved position.
- **Play a friend**: a friend game that starts at the saved position, shared with its link like any friend game. Pass-along works as usual. Back to the saved position is offered in pass-along but not once a friend plays online, so nobody wipes the other player's moves. **Play again** in any of these games starts from the saved position again.
- **Rename** (1 to 60 characters) and **Delete** (asks first; games already started from it keep going).

How it works: a position is stored as the game's move list from the start, and a game from it is seeded with those moves, so repetition and the 50-move rule still see the whole history. The data lives in two extra tables, `saved_positions` (per player) and `room_origins` (per room started from a position). They are created with `CREATE TABLE IF NOT EXISTS` at start-up on SQLite and PostgreSQL, so existing data is kept and the schema version stays 5.

Routes (all position routes need `X-Player-Token`; another player's position answers 404 "No such saved position"):

- `POST /api/positions` with `{code, token}` saves the seat's position.
- `GET /api/positions` lists the player's positions.
- `PATCH /api/positions/{id}` with `{name}` renames one.
- `DELETE /api/positions/{id}` deletes one.
- `POST /api/positions/{id}/start` with `{kind: computer|friend|watch, level, colour}` starts a game and answers `{code, token, slot, colour}`.
- In a room started from a position: `POST /api/rooms/{code}/reset-position` with `{token, version}`, `POST /api/rooms/{code}/take-over-side` with `{token, colour}`, and `POST /api/rooms/{code}/best-line` with `{token}`. The best line uses the hint strength and the engine queue's busy limits.

## Tactics puzzles

The Tactics tab lists six themes: Forks, Pins, Skewers, Discovered attacks, Mate in 1 and Mate in 2, about 300 puzzles each (`puzzles/<theme>.json`, 1,800 in all, under 300 KB). **Solve** opens the first unsolved puzzle of the theme, easier ones first. The opponent's set-up move is played, then you find the solution: a correct move gets the opponent's reply after 300 ms; a wrong move is shown, taken back after 600 ms with "Not this one. Try again.", and you can retry as often as you like. **Hint** first marks the piece to move, then draws the arrow. **Show solution** plays the rest at 800 ms per move and does not count the puzzle as solved. Any checkmate counts as a solution. Moves are checked on the server, so the page never holds the answer.

Puzzles from the Lichess puzzle database, released under CC0 (https://database.lichess.org/#puzzles). The credit is shown under the Tactics list and on the puzzle screen, and recorded in `puzzles/LICENSE.md` and `static/ASSETS.md`. Nothing is downloaded at runtime. Puzzles are loaded once at start-up (folder: `JUSTCHESS_PUZZLES_DIR`, default `puzzles/`); a puzzle that fails a check (an illegal move, a mate theme that is not mate, the wrong number of moves, the wrong theme) is skipped and logged with its id. Without the folder the Tactics tab says "Puzzles are not installed".

Routes: `GET /api/puzzles` (`[{theme, label, count}]`), `GET /api/puzzles/{theme}` (`[{id, rating}]`), `GET /api/puzzles/{theme}/{id}` (the position, the set-up move and the legal moves, never the solution), `POST /api/puzzles/{theme}/{id}/check` with `{ply, uci}` (`correct` with the reply, `solved` or `wrong`), and `POST /api/puzzles/{theme}/{id}/hint` with `{ply, level}` where level is `piece`, `move` or `solution`. An unknown theme or id is 404; a bad ply, level or illegal move is 400.

**Re-running the curation.** The set is made once by `scripts/curate_puzzles.py` from the Lichess dump (about 300 MB compressed), downloaded into the git-ignored `data/` folder:

```bash
curl -L -o data/lichess_db_puzzle.csv.zst https://database.lichess.org/lichess_db_puzzle.csv.zst
zstd -dc data/lichess_db_puzzle.csv.zst | uv run --frozen python scripts/curate_puzzles.py -
```

It keeps rows tagged with the theme with Popularity ≥ 80, NbPlays ≥ 500 and a rating from 600 to 2200, runs the same validator the app uses, then samples 300 per theme evenly across the rating range with a fixed seed (`--seed`). It writes `puzzles/*.json` and `puzzles/LICENSE.md` (date, filter and seed), and writes nothing and exits 1 when a theme ends with fewer than 250 puzzles or the files would pass 5 MB. A plain CSV path works in place of `-`. The run takes a few minutes on a Raspberry Pi 5.

## Endgame trainer

The hub's **Endgames** tab lists 12 positions in four groups: **Queen mate**, **Rook mate**, **King and pawn** and **Opposition**. **Play** opens `/learn/endgames/{id}`, where you play the side to move and the computer defends at full strength (Stockfish skill 20, 1 s a move, through the same queue as games against the computer). The status names the goal and the place, for example "Mate with the rook. Goal: checkmate. Position 1 of 3."

- **Goals.** `mate`: checkmate the defender; any draw (stalemate, insufficient material, threefold repetition, the 50-move rule) or being mated fails. `promote`: promote a pawn; losing every pawn, a draw or being mated fails. `draw`: hold for 30 of your moves (shown as "Move n of 30"), or reach a draw by repetition, the 50-move rule, stalemate or insufficient material; only being mated fails. Mating the defender passes every goal. An attempt longer than 300 half-moves ends.
- **On the screen.** "Computer is thinking…" shows while the reply is coming, and the board waits. **Hint** shows the position's tip (no engine is used). **Start again** goes back to the start. A passed position is marked **Done** on this device (`localStorage`, group `endgames`) and offers **Next position**. The attempt is kept in the tab's `sessionStorage`, so a reload carries on.
- **Needs Stockfish.** The positions can be listed without an engine, but playing needs one: without it the tab says "Needs Stockfish: <reason>" and Play is disabled. When the engine is busy (16 or more requests waiting, or a reply still not there after 30 s) or away, the move is taken back with the reason. More than 30 moves a minute from one address are refused with "Too many moves too fast. Wait a moment."

**Content files.** The positions are hand-written YAML in `endgames/` at the project root, one file per group: `queen-mate.yaml`, `rook-mate.yaml`, `king-pawn.yaml` and `opposition.yaml`. Each position has an `id` (lower-case letters, digits and hyphens, 3 to 40 characters, unique across the files), a `title` (up to 60 characters), a `fen` (the player is the side to move), a `goal` (`mate` for the two mate groups; `promote` or `draw` for the pawn groups) and a `hint` (up to 200 characters, in our own words). They are read once at start-up: a position that is not legal, already over, has the wrong material for its goal, or repeats an id is skipped and logged with its id, and other files in the folder are ignored. Without the folder the tab says "No endgame positions are installed". Restart the app after editing a file.

Routes: `GET /api/endgames` (`{installed, available, reason, categories}`), `GET /api/endgames/{id}` (the position and its legal moves; 404 "No such position"), and `POST /api/endgames/{id}/play` with `{moves}`: the whole move list from the start position, ending with your move. The server keeps no attempt: it replays the moves (400 when one is illegal, the list has even length or is too long), judges, adds the defender's reply while the attempt is still playing, and answers `{status, reason, reply, playerMoves, movesLeft}` with the boards to draw. A move that ends the attempt never goes to the engine.

## Opening lessons

Open a lesson from the hub's Openings, Traps or Defence tab, or open `/learn/{id}`. During a game the trainer opens in the **Learn openings** drawer, with its own board, while the game keeps running; the drawer lists openings only.

- **Walkthrough:** Next plays each move with its note beside the scoresheet row; Back and Restart step back.
- **Practise:** you play the lesson's side (switch with **Practise as White / Black**) and the trainer plays the replies. **Hint** marks the piece to move. After 3 misses on a move, a dashed arrow shows it, with its note. An illegal move is refused as illegal. A legal move off the line is shown as "Legal, but not this line", with **Keep playing freely** (both sides, not part of the lesson) or **Back to the line**.

The app ships 25 lessons in `lessons/`:

- **Openings (10):** `italian`, `monte-carlo`, `ruy-lopez`, `sicilian`, `french`, `caro-kann`, `queens-gambit`, `london`, `kings-indian`, `scandinavian`.
- **Traps (4):** `legals-mate`, `fried-liver`, `fishing-pole`, `englund-gambit-trap`.
- **Tactics (7, kind `tactic`, listed on the Tactics tab above the puzzle sets):** forks (`fork-knight`, a knight fork of king and rook; `fork-trick`, the pawn fork trick in the Italian Four Knights, as Black), pins (`pin-win-piece`, a pawn attacks a pinned knight; `pin-the-queen`, a guarded bishop pins the queen to the king), skewers (`skewer-bishop`, king and queen; `skewer-rook`, along a rank) and `battery-mate` (two pieces lined up on one diagonal, file or rank; pushing e5 opens a queen-and-bishop battery on h7 and attacks its defender). All but the fork trick start from a middlegame or endgame position; every learner move was checked with Stockfish 19.
- **Defence (4):** `scholars-mate-defence`, `fried-liver-defence`, `early-queen-raids`, `wayward-queen`.

The lines are standard theory and the notes are written for JustChess. `tests/test_lessons.py` loads every file and fails on any skip.

**Adding a lesson.** Put a `.yaml`, `.yml` or `.json` file in the lessons folder (`lessons/`, or the folder named by `JUSTCHESS_LESSONS_DIR`). The file name without its extension is the lesson id and its address (`lessons/caro-kann.yaml` is `/learn/caro-kann`): lowercase letters, digits and dashes, at most 48 characters. The folder is checked on each lesson request, so a new or edited file appears without a restart. A file that breaks a rule is skipped and the server log names it with the reason (for example `Skipped lesson file caro-kann.yaml: move 3: 'Nf6' is not legal in this position`); the other lessons still load.

```yaml
name: Caro-Kann Defence          # required, at most 80 characters
kind: opening                    # optional: opening (default), trap, defence or tactic; picks the hub tab
aliases: [Caro-Kann]             # optional list
eco: B10                         # optional; a letter A-E and two digits, only when verified
side: black                      # required: the side the learner practises by default
start: startpos                  # optional: startpos (default) or a FEN
moves:                           # required: 1 to 60 moves, in order from the start
  - san: e4                      # required, legal in the position
    uci: e2e4                    # optional; when given it must be the same move as the SAN
    note: White takes the centre.  # required, at most 280 characters
  - san: c6
    note: Black prepares d5, keeping the light-squared bishop free.
    alternatives:                # optional: other GOOD moves, shown as "Also good" (explain wrong tries in the note)
      - san: e5
        note: The open game.
objectives:                      # optional: shown before the walkthrough and at the end
  - Challenge the centre with d5.
```

Unknown fields are refused (so a typo is reported, not ignored). Files over 64 KB, symlinks and anything that is not a regular file are skipped. YAML is read with `yaml.safe_load` only.

The routes: `GET /api/lessons` lists the lessons (id, name, kind, aliases, eco, side, number of moves; `?kind=opening|trap|defence|tactic` lists one kind, any other value is 400), `GET /api/lessons/{id}` returns one with its steps (each with `fenBefore`, `fenAfter`, `legalBefore`, `san`, `uci`, `note`), and `POST /api/position/move` with `{fen, uci}` plays a free-play move. That last route keeps no state, so it cannot report repetition draws.

## Stockfish

The app makes the [Stockfish](https://stockfishchess.org/) chess engine available during startup. Outside Vercel, it looks for an engine in this order:

1. `STOCKFISH_PATH`, when it points to an executable file;
2. `stockfish` on the system `PATH`;
3. a copy this app installed earlier under `.engines/stockfish-sf_19/`;
4. otherwise it downloads the pinned official `sf_19` build for Linux (aarch64 or x86-64) or macOS from GitHub, checks its SHA-256 checksum before extracting anything, and installs only the engine binary into `.engines/stockfish-sf_19/`.

On Vercel, startup first uses the pinned binary bundled at build time; if it is missing, the normal checksum-verified download to `/tmp` remains available as fallback. Set `STOCKFISH_AUTO_INSTALL=0` to turn off runtime downloads. If no engine can be found or installed, the failure is logged and the app starts normally without one. Once a binary is found the app opens one Stockfish process for [Play the computer](#play-the-computer), and stops it when the app stops. `GET /api/engine` reports whether the computer is available (the process is running), where the binary came from (`env`, `path`, `cached` or `downloaded`), its version, and the `reason` when it is unavailable. The binary's path is never exposed. The `.engines/` and generated `.vercel-stockfish/` folders are ignored by git.

Stockfish is licensed under the GPLv3. The Vercel function bundle includes the license and a source pointer for the exact `sf_19` release. See the [Stockfish source and license guidance](https://github.com/official-stockfish/Stockfish#terms-of-use) for the corresponding-source terms.

## Design system and demo page

The "Club Set" design system lives under `static/` as plain files: native ES modules and CSS with no build step and no npm dependency.

- `static/css/tokens.css`: every colour, type, radius and motion token. Light and dark themes follow the device unless `data-theme` is set; three board themes (`data-board`: `walnut-maple`, `tournament`, `rosewood`). Reduced motion sets the durations to 0.
- `static/css/base.css` and `static/css/board.css`: fonts, type roles, the four button roles, the focus ring, the logo mark, the settings controls, and the board frame, squares, labels, highlights and promotion picker.
- `static/js/board/board.js`: `createBoard(element, options)`. The caller must answer every move it emits, either with `set({ fen, ... })` or with `reject()` on any failure; until then the board stays locked.
- `static/js/settings.js` and `static/js/settings-panel.js`: the per-device settings store (`justchess.settings.v1`) and its panel. `static/js/boot.js` applies the saved theme and board before first paint; load it with a plain `<script>` in `<head>`.

The game screen is built on it, also as plain ES modules with no build step: `static/js/app.js` (routing and wiring), `api.js` (HTTP client), `live.js` (socket and reconnect), `seat-store.js`, `screen-state.js` (the screen state machine), `view-model.js` (everything the screen shows, computed from the server snapshot), `share.js`, `hooks.js` (extension points for later units), `room-flow.js` (joining a room and handling action answers), `captures.js` (the captured row, from the move list), `layout.js` (the board-fit rules, mirrored from the CSS for tests), `share-dialog.js` and `qr-canvas.js` (the share dialog and its QR code) and `static/js/screens/`. Styles are in `static/css/app.css`. The opening trainer is in `static/js/training/` (`trainer-state.js` is its pure state machine, `trainer.js` the view, `arrow.js` and `lessons-api.js`), styled by `static/css/training.css`.

With the app running, open `/static/demo/board.html` to see every board and page theme, both orientations and label modes, a scripted game, the promotion picker, the settings panel and a contrast self-check.

Tests: `node --test tests/js/` runs the JavaScript tests (Node 24, built-in runner). `uv run --frozen pytest -q` runs them too, through `tests/test_frontend_js.py`.

Credits. All assets are self-hosted and listed with their pinned source and sha256 in `static/ASSETS.md`:

- Pieces: cburnett, CC BY-SA 3.0. The chess pieces are by Colin M.L. Burnett, taken unchanged from the Lichess repository (which lists its copy as GPLv2+); see `static/pieces/cburnett/LICENSE.md`.
- Fonts: Libre Caslon Display and Libre Caslon Text (Pablo Impallari and contributors) and Atkinson Hyperlegible (Braille Institute of America), all under the SIL Open Font License 1.1, from the `@fontsource` packages, version 5.3.0. The licence texts are in `static/fonts/`.

## Monitoring

`GET /api/health` answers 200 `{"status":"ok","database":"ok","engine":"available"}` when the database answers and the engine is available, else 503 naming the failing part (no error details). `.github/workflows/monitor.yml` runs `scripts/check_site.py` against Production: every 30 minutes only the page and its files, which Vercel serves without starting the app, so the database stays asleep; once a day, soon after the maintenance job, also the health answer, a 2 s response limit and the protected routes. A server or database fault can therefore go unseen for up to a day. GitHub emails the owner when a run fails. **The monitor is switched off on GitHub**; to use it, open Actions → monitor → Enable workflow. By hand: `python scripts/check_site.py page|full https://justchess.mijnesite.be`. `.github/workflows/tests.yml` runs the full test suite on every push. Targets: 99% availability per 30 days, 95% of moves delivered within 2 s.

## Current limitations

SQLite requires one Uvicorn worker; PostgreSQL supports shared room coordination. Vercel Production deploys from `main`; Preview runtime verification remains a release prerequisite. Web Push for closed tabs needs VAPID keys and HTTPS beyond localhost. Lessons are curated linear lines; no opponent-branching decision tree, arbitrary-move evaluation or Monaco lesson yet. Preserve the private player bookmark before clearing browser data.
