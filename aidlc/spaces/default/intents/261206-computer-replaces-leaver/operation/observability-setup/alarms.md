# Alarms: The computer takes over from a player who left

## Decision

No new alarm (Q1 = B, message 723c18bf). The production monitor (`.github/workflows/monitor.yml`, a free GitHub Actions workflow on this public repository) stays as it is.

## What still alerts

| Step | Fires when | Notification |
|---|---|---|
| Health | `/api/health` fails, or the database or engine is not ok | GitHub emails the owner on a failed run |
| Warm latency | A warm request takes more than 2 s | Same |
| Homepage and cron | The homepage changes shape, or the cron route is unprotected | Same |
| Saved positions routes | `/api/positions` without a token answers anything but 403 | Same |

## Gap accepted

`/api/health` would still pass if `POST /api/rooms/{code}/replace-opponent` failed to deploy, and a broken switch would only show in the Vercel function logs or through a player. The route was checked on Production right after the release (403 and 409 as expected, deployment-execution/smoke-test-results.md).

## Escalation

The owner is the sole maintainer and is notified by GitHub email. If a failure follows a release, use `operation/deployment-pipeline/rollback-runbook.md`.
