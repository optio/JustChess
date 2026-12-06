# Smoke Test Results: The computer takes over from a player who left (Preview)

Target: Preview deployment of PR #6, branch `feature/computer-replaces-left-opponent`, commit `de7290e`, reached through `vercel curl` because the Preview is behind Vercel Authentication. Regression check as chosen in deployment-pipeline Q2: API calls with fresh rooms, no browser. The new switch cannot be clicked through here (it needs an opponent away for 24 hours); it is covered by the local and CI tests.

| # | Check | Result |
|---|-------|--------|
| 1 | `/api/health` | `{"status":"ok","database":"ok","engine":"available","version":"de7290e"}` |
| 2 | Home page loads | HTML served |
| 3 | New client code deployed | `static/js/view-model.js` holds "Play the computer instead" and "Your friend took over from the computer."; `static/js/your-games.js` holds "The computer is playing for you" |
| 4 | Game against the computer (beginner, White): play e4 | 200 |
| 5 | The computer replies | Replied within about 2 s (1. e4 e6), real Stockfish on Vercel |
| 6 | Friend room opens | `waiting`, seat A, `replaced: false` |
| 7 | New route refuses a stranger | `POST /replace-opponent` with an unknown token → 403 |
| 8 | New route refuses while nobody left | Seat A's own token, no opponent → 409; the room stays `waiting` with no computer |

**Result: PASS (8/8).**

A first run of check 5 looked for two entries in `moveList`; that list is numbered by full moves, so it read one entry and waited out. The rerun checks that it is White's turn again, which passed. This was a mistake in the check script, not in the app.

## Test data left behind

Rooms `GCO8RZ` and `TP55D7` (computer games from the first run), `J6MT63` (computer game) and `3IUA4U` (friend room) remain in the shared Neon database. They are ordinary housekeeping data and age out through the daily cleanup cron. Nothing destructive ran.

## Production (commit `c491b61`, https://just-chess.vercel.app)

Same checks, plain HTTPS, run right after the merge of PR #6.

| # | Check | Result |
|---|-------|--------|
| 1 | `/api/health` | `{"status":"ok","database":"ok","engine":"available","version":"c491b61"}` |
| 2 | Home page loads | HTML served |
| 3 | New client code deployed | Both new strings in `view-model.js`, "The computer is playing for you" in `your-games.js` |
| 4 | Game against the computer (beginner, White): play e4 | 200 |
| 5 | The computer replies | Within about 2 s (1. e4 e5) |
| 6 | Friend room opens | `waiting`, seat A, `replaced: false` |
| 7 | New route refuses a stranger | 403 |
| 8 | New route refuses while nobody left | 409; room unchanged |

**Result: PASS (8/8).** Test data left behind: rooms `R2ZIJZ` (computer game) and `L3SVUX` (friend room), housekeeping data that ages out through the daily cleanup.
