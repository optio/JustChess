# Alarms: Saved Positions

## New check (Q1, message 071cd0d9)

Added to `.github/workflows/monitor.yml` (runs at :07 and :37 every hour, and on demand):

| Step | Fires when | Severity | Notification |
|------|------------|----------|--------------|
| Saved positions routes | `GET /api/positions` without a player token answers anything but 403, or takes more than `MAX_SECONDS` (2 s) | Same as the other monitor steps: one failed run counts against the 99% availability SLO | GitHub emails the repository owner on a failed run |

Why 403: the route checks the player token first, so a 403 proves the route is deployed and the database answers, without reading or writing anyone's positions. A missing route answers 404 or 405.

Checked on the Preview through `vercel curl`: 403. Production answers 404 until PR #4 is merged.

## Timing note for the merge

The monitor runs from `main`. The check and the code arrive with the same merge, but Production goes live only after the CI `tests` check (about 7 minutes). A scheduled run in that window fails once with 404. That single failure is expected; it should not recur after the deployment is live.

## Existing alarms (unchanged)

Health (database and engine), warm latency ≤ 2 s, homepage content and cron protection. Escalation: the owner is the sole maintainer and is notified by GitHub email; follow `operation/deployment-pipeline/rollback-runbook.md` if a failure follows a release.
