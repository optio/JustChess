# CD Configuration: The computer takes over from a player who left

## Sources

- Existing pipeline: `.github/workflows/tests.yml`, `vercel.json`, HANDOVER.md (Deployment), and the previous record `261126-saved-positions/operation/deployment-pipeline/cd-config.md`.
- Owner answers: Q1 = branch + pull request, Q2 = regression check on Preview and Production (message `b74550bc`, deployment-pipeline-questions.md).
- Build and Test: 476 passed / 20 skipped (pytest), 246/246 (node), 24/24 on PostgreSQL 17, 43/43 browser tests in Chromium, NFR3 p95 10.9 ms (`construction/build-and-test/test-results.md`).

## Pipeline changes

None. This work needs no new workflow step, environment variable, secret, `vercel.json` key or migration job. The new `room_replacements` table is created by the app at start-up (additive runtime schema, `IF NOT EXISTS`, `SCHEMA_VERSION` 5).

## Release flow

```mermaid
flowchart LR
  A[Commit on feature/computer-replaces-left-opponent] --> B[Push branch]
  B --> C[GitHub Actions: tests]
  B --> D[Vercel Preview deployment]
  D --> E[Preview regression check]
  C --> F[Pull request to main, closes issue 2]
  E --> F
  F -->|CI green, owner merges| G[main push]
  G --> H[Vercel Production]
  H --> I[Production regression check]
```

Text fallback: commit on `feature/computer-replaces-left-opponent` and push it. CI runs and Vercel builds a Preview. Run the Preview regression check. Open a pull request to `main` that closes issue #2; when CI is green and the owner merges it, Vercel deploys Production and the same regression check runs there.

## What goes into the commit

- The feature code, tests and README paragraph (see code-generation/code-summary.md), the new PostgreSQL scenario in `tests/test_postgres.py`, and this work's record `aidlc/spaces/default/intents/261206-computer-replaces-leaver/` (including the NFR3 timing check).
- Workflow records also pending on the branch: refreshed CodeKB docs under `aidlc/spaces/default/codekb/JustChess/` and `intents.json`.
- The branch already holds the unpushed commit 60635fd (saved-positions Production results); it goes out with this push.
- Deployment Execution shows the owner the list before committing; nothing is committed or pushed without that go-ahead.

## Environment promotion matrix

| Environment | Trigger | Database | Gate before it |
|---|---|---|---|
| Local | Working tree | Throwaway SQLite / disposable PostgreSQL 17 | Build and Test (done) |
| Preview | Push of the feature branch | Shared production Neon (HANDOVER.md) | CI `tests` on the branch |
| Production | Merge of the pull request into `main` | Production Neon | CI green on the PR, owner merge, Preview check passed |

## Feature flags

None. The feature is additive (a button that only appears when the opponent has left, a new route, a runtime table) and goes live with the deployment. The kill switch is the rollback in rollback-runbook.md.
