# Smoke Test Results: Saved Positions (Preview)

Target: Preview deployment `just-chess-hf2wq82sp` (commit `fbf534c`), reached through `vercel curl` because the Preview is behind Vercel Authentication. Checks ran against the API with a fresh test player, not through a browser; the real-Chromium UI flows ran in Build and Test.

| # | Check | Result |
|---|-------|--------|
| 1 | `/api/health` | `{"status":"ok","database":"ok","engine":"available","version":"fbf534c"}` |
| 2 | Save a position from a friend game after 1. e4 e5 | 201, automatic name "Move 2, White to move, vs a friend, 6 Dec" |
| 3 | List positions | `['Smoke test']` after rename |
| 4 | Rename to "Smoke test" | 200 |
| 5 | Rename with another player's token | 404 (reveals nothing) |
| 6 | Start "Play the computer" (beginner, White) | Board equals the saved FEN; origin shows the name, 2 plies, reset allowed |
| 7 | Play Nf3, wait for the computer's reply, then "Back to the saved position" | Reply arrived (real Stockfish on Vercel); reset restored the saved FEN |
| 8 | Start "Watch the computer" and ask for one computer move | 200; the computer moved White (autoplay on) |
| 9 | Best line | `["Nf6","d3","d5","exd5","c6"]`: 5 moves in standard notation |
| 10 | Delete the position | 200; the list is empty |

**Result: PASS (10/10).**

## Test data left behind

The saved position was deleted. The test player and its three rooms (`PCZQI1`, the computer game and `JNXY4E`) remain in the shared Neon database. They are ordinary housekeeping data and age out through the daily cleanup cron.
