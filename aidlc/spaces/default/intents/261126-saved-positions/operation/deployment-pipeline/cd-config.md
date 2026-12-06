# CD Configuration: Saved Positions

## Sources

- Existing pipeline: `.github/workflows/tests.yml`, `vercel.json`, HANDOVER.md (Deployment), and the earlier record `261115-compact-player-footer/operation/deployment-pipeline/cd-config.md`.
- Owner answers: Q1 = branch + pull request, Q2 = Preview smoke check (message `7fa1528f`, deployment-pipeline-questions.md).
- Build and Test: 501 passed / 18 skipped (pytest), 242/242 (node), 23/23 on PostgreSQL 17 (`construction/build-and-test/test-results.md`).

## Pipeline changes

None. Saved positions needs no new workflow step, environment variable, secret, `vercel.json` key or migration job. The new tables are created by the app at start-up (additive runtime schema, `IF NOT EXISTS`, `SCHEMA_VERSION` 5).

## Release flow for this feature

```mermaid
flowchart LR
  A[Commit on feature/saved-positions] --> B[Push branch]
  B --> C[GitHub Actions: tests]
  B --> D[Vercel Preview deployment]
  D --> E[Preview smoke check, then delete test data]
  C --> F[Pull request to main]
  E --> F
  F -->|CI green, owner merges| G[main push]
  G --> H[Vercel Production, aliased after tests pass]
  H --> I[Production smoke check]
```

Text fallback: commit on `feature/saved-positions` and push it. CI runs and Vercel builds a Preview. Run the Preview smoke check and delete its test data. Open a pull request to `main`; when CI is green and the owner merges it, Vercel deploys Production (held by the `tests` check where Deployment Checks is enabled) and a short Production smoke check follows.

## What goes into the commit

- The saved-positions code, tests and docs (see code-generation/code-summary.md), the new PostgreSQL test in `tests/test_postgres.py`, and this intent's record `aidlc/spaces/default/intents/261126-saved-positions/`.
- Other pending edits on the branch (CodeKB docs, `intents.json`, an earlier intent's audit file) are workflow records. Deployment Execution shows the owner the full list before committing; nothing is committed or pushed without that go-ahead.

## Environment promotion matrix

| Environment | Trigger | Database | Gate before it |
|-------------|---------|----------|----------------|
| Local | Working tree | Throwaway SQLite / disposable PostgreSQL 17 | Build and Test (done) |
| Preview | Push of `feature/saved-positions` | Shared production Neon (per HANDOVER.md) | CI `tests` on the branch |
| Production | Merge of the pull request into `main` | Production Neon | CI green on the PR, owner merge, Preview smoke passed |

## Feature flags

None. The feature is additive (a new tab, a new button, new routes) and goes live with the deployment. The kill switch is the rollback in rollback-runbook.md.
