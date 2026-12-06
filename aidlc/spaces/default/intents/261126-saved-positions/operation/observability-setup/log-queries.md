# Log Queries: Saved Positions

Vercel function logs (dashboard → just-chess → Logs). Filters to keep handy:

| Question | Filter |
|----------|--------|
| Are saved-position routes failing? | Path contains `/api/positions`, status 5xx |
| Is the best line timing out or busy? | Path contains `/best-line`; status 503 or 409, or duration above 10 s |
| Is the reset or take-over refused unexpectedly? | Path contains `/reset-position` or `/take-over-side`, status 409 |
| Is someone hammering saves? | Path `/api/positions`, status 429 (player rate limit) |

The CLI equivalent for a quick look: `vercel logs <deployment-url>`.

Retention follows the Vercel plan (Hobby keeps runtime logs for a short window). Log lines carry no player tokens: the app logs no request headers.
