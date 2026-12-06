# Dashboards: Saved Positions

No new dashboard. JustChess runs on Vercel without CloudWatch; the existing views stay the place to look (record 261115-compact-player-footer/operation/observability-setup/dashboards.md).

| View | Where | What to watch for saved positions |
|------|-------|-----------------------------------|
| Monitor history | GitHub → Actions → monitor | The new "Saved positions routes" step stays green (availability SLO input) |
| Function logs | Vercel → just-chess → Logs, filter path `/api/positions` or `/best-line` | 5xx responses, timeouts on `best-line` (engine work) |
| Usage | Vercel → just-chess → Observability (Functions) | Function duration after the release; `best-line` adds engine work at hint strength |
| Database | Neon console → Monitoring | Rows and storage growth of `saved_positions` (no overall limit per player, FR1.4) |

Sources: Q1 answer (message 071cd0d9); deployment-execution/health-check-report.md.
