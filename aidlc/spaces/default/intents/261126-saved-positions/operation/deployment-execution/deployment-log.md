# Deployment Log: Saved Positions

All times UTC, 2026-12-06.

| Step | Result |
|------|--------|
| Pre-checks | GitHub CLI and Vercel CLI 65.16.0 signed in; no migration; Build and Test green |
| Commit | `fbf534c` "Save positions from games and train them from a Saved tab" on `feature/saved-positions` (60 files: feature code, tests, README/HANDOVER, workflow records), per Q1 (message 6311c499) |
| Push | `origin/feature/saved-positions` created |
| Pull request | https://github.com/optio/JustChess/pull/4 (base `main`) |
| CI | `tests` passed on push and on the pull request (GitHub Actions runs 47592954271 and 47592968302: Python with PostgreSQL 17 and Chrome, plus Node) |
| Preview | https://just-chess-hf2wq82sp-sachavandewalle-6312s-projects.vercel.app (Ready, behind Vercel Authentication); `/api/health` reports version `fbf534c` |
| Preview smoke | Passed (smoke-test-results.md) |
| Production | **Not deployed yet.** It deploys when pull request #4 is merged into `main` (owner's merge, per the release plan). Current Production stays on the deployment from 9 days ago. |
| Database migration | None. The tables were created by the Preview at start-up in the shared Neon database (additive, `SCHEMA_VERSION` 5). |

## Rollback

Not needed. If a problem appears after the merge, follow `operation/deployment-pipeline/rollback-runbook.md` (Vercel instant rollback, or revert the merge).
