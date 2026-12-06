# Observability Setup Questions: The computer takes over from a player who left

## Evidence

- Monitoring already exists (records 261115-compact-player-footer and 261126-saved-positions, observability-setup): `.github/workflows/monitor.yml` runs every 30 minutes. It checks `/api/health` (database and engine), warm latency ≤ 2 s, the homepage and cron protection, and that `/api/positions` refuses a request without a token (403). GitHub emails the owner when a run fails. SLOs: 99% availability and 95% of moves within 2 s, over 30 days.
- This work adds one route, `POST /api/rooms/{code}/replace-opponent`, and one runtime table. Its errors reach the Vercel function logs like every other route (`logger.exception("Database error in room %s", ...)`); tokens are never logged. No client telemetry, by design.
- Production is healthy on `c491b61` (deployment-execution/health-check-report.md). A request with an unknown room and a made-up token answers 403 in about 0.12 s once warm (7 s on the first, cold call), and touches no data.
- `/api/health` would still pass if this route failed to deploy.

## Q1. [Operations engineer] Should the production monitor also watch the new route?

A. Add one cheap step to monitor.yml: `POST /api/rooms/ZZZZZZ/replace-opponent` with a made-up token must answer 403 within the same 2 s limit (it runs after the warm-up). This proves the route is live without touching anyone's data. The change goes to `main` through a small pull request. (Recommended: same as the saved-positions check.)
B. No change: the existing health, latency, homepage and saved-positions checks are enough.
X. Other (please specify)

[Answer]: B. No change (message 723c18bf). The owner first asked whether the monitor is part of Vercel's free plan (message 52a76cc4); it is a GitHub Actions workflow, free for this public repository, adding one request per run on Vercel's free plan. With that, the owner chose no change.
