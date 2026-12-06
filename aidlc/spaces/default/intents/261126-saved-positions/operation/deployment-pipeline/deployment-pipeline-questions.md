# Deployment Pipeline Questions: Saved Positions

## Evidence

- The pipeline already exists and this feature does not change it: every push runs `.github/workflows/tests.yml` (job `tests`, Python with PostgreSQL 17 and Chrome, plus Node). Vercel builds every branch: other branches become Preview deployments, and `main` deploys Production (HANDOVER.md, Deployment; earlier record 261115-compact-player-footer/operation/deployment-pipeline/).
- No new package, environment variable, secret or `vercel.json` change. The two new tables (`saved_positions`, `room_origins`) are created at start-up through the additive runtime schema; `SCHEMA_VERSION` stays 5, so no data is reset.
- The work sits uncommitted on the local branch `feature/saved-positions`, which also carries unrelated pending edits (CodeKB docs, an audit file and intents.json from earlier work).
- HANDOVER.md says Preview and Production share one Neon database, so a Preview deployment would create the new tables in the production database (additive and harmless) and Preview checks touch production data.

## Q1. [Release engineer] How should saved positions reach production?

Context: `main` deploys Production as soon as it is pushed (after the `tests` check). A branch push only makes a Preview.

A. Commit on `feature/saved-positions`, push the branch (CI + Vercel Preview), open a pull request, and merge it to `main` once CI is green. That merge deploys Production. (Recommended: matches the branch you asked for and keeps a review point.)
B. Commit on the branch, then merge it into `main` locally and push `main`. Production deploys after CI.
C. Commit and push the branch only (CI + Preview). Decide about Production later.
X. Other (please specify)

[Answer]: A. Branch + pull request (message 7fa1528f).

## Q2. [Release engineer] Check the Preview before Production?

Context: Preview uses the same Neon database as Production, so a check there writes real rows (they can be deleted afterwards).

A. Yes: a short smoke check on the Preview URL (save a position from a test game, see it on the Saved tab, start a computer game from it, reset, delete it), then remove the test data. (Recommended)
B. No: rely on CI and the local test run, and check Production right after the merge.
X. Other (please specify)

[Answer]: A. Smoke check on the Preview URL, then remove the test data (message 7fa1528f).
