# Dashboards: The computer takes over from a player who left

No new dashboard. JustChess runs on Vercel without CloudWatch; the existing views stay the place to look (record 261115-compact-player-footer/operation/observability-setup/dashboards.md).

| View | Where | What to watch for this feature |
|---|---|---|
| Monitor history | GitHub → Actions → monitor | Unchanged steps stay green (the new route is not part of it, Q1) |
| Function logs | Vercel → just-chess → Logs, filter path `/replace-opponent` or `/join` | 5xx responses; 503 when the engine was unavailable |
| Usage | Vercel → just-chess → Observability (Functions) | Function duration after the release; the switch adds one transaction and one computer reply |
| Database | Neon console → Monitoring / SQL | Rows in `room_replacements` (one per switched room; removed with the room by the daily cleanup) |

Sources: Q1 answer (message 723c18bf); deployment-execution/health-check-report.md.
