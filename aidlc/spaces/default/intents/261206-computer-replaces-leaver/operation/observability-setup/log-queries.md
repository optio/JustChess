# Log Queries: The computer takes over from a player who left

Vercel function logs (dashboard → just-chess → Logs). Filters to keep handy:

| Question | Filter |
|---|---|
| Is the switch failing? | Path contains `/replace-opponent`, status 5xx |
| Is the engine refusing the switch? | Path contains `/replace-opponent`, status 503 (the switch was rolled back) |
| Are players refused unexpectedly? | Path contains `/replace-opponent`, status 409 (opponent not gone, game over) or 403 (no seat) |
| Does taking a side back fail? | Path contains `/join`, status 5xx, after a switch in the same room |
| Database errors in a room | Message contains `Database error in room` |

The CLI equivalent for a quick look: `vercel logs <deployment-url>`.

Retention follows the Vercel plan (Hobby keeps runtime logs for a short window). Log lines carry room codes but no seat tokens (NFR4): the app logs no request headers or bodies, and `room_replacements` stores only token hashes.
