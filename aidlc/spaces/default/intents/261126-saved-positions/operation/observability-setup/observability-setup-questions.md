# Observability Setup Questions: Saved Positions

## Evidence

- Monitoring already exists and was set up with the owner on 2026-11-15 (record 261115-compact-player-footer/operation/observability-setup/): `.github/workflows/monitor.yml` checks `/api/health` (database and engine), warm latency ≤ 2 s, the homepage and cron protection every 30 minutes, and GitHub emails the owner on a failed run. SLOs: 99% availability and 95% of moves within 2 s, over 30 days.
- Saved positions adds new routes (`/api/positions*`, reset, take-over, best-line) and two tables. Their errors already reach the Vercel function logs like every other route. No client telemetry is collected, by design.
- The Preview smoke check passed (deployment-execution/smoke-test-results.md). Production deploys when PR #4 is merged.

## Q1. [Operations engineer] Should the production monitor also watch saved positions?

Context: `/api/health` would still pass if the saved-positions routes failed to deploy, because it checks only the database and the engine.

A. Add one cheap step to monitor.yml: `GET /api/positions` without a player token must answer 403 within the same 2 s limit. That proves the new routes are live without touching anyone's data. The change goes into PR #4. (Recommended)
B. No change: the existing health, latency and homepage checks are enough.
X. Other (please specify)

[Answer]: A. Add the `GET /api/positions` 403 check to monitor.yml in PR #4 (message 071cd0d9).
