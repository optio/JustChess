# Deployment Pipeline Questions: The computer takes over from a player who left

## Evidence

- The pipeline already exists and this work does not change it: every push runs `.github/workflows/tests.yml` (job `tests`: Python with PostgreSQL 17 and Chrome, plus Node). Vercel builds every branch: other branches become Preview deployments behind Vercel authentication, and `main` deploys Production (HANDOVER.md, Deployment; record 261126-saved-positions/operation/deployment-pipeline/).
- No new package, environment variable, secret or `vercel.json` change. The new `room_replacements` table is created at start-up through the additive runtime schema; `SCHEMA_VERSION` stays 5.
- The work sits uncommitted on `feature/computer-replaces-left-opponent`, which was created from the latest `main` and already carries one unpushed commit (60635fd, the saved-positions Production results). The branch also carries refreshed CodeKB docs and `intents.json`.
- Preview and Production share one Neon database (HANDOVER.md), so Preview checks write real rows.
- "Play the computer instead" only appears once the opponent has been away for `claim_win_away_hours` (24 h). A Preview or Production check therefore cannot reach the new button within minutes without a real 24-hour-old game; the switch itself is covered by the local and CI tests.

## Q1. [Release engineer] How should this reach production?

Context: `main` deploys Production as soon as it is pushed. A branch push only makes a Preview.

A. Commit on `feature/computer-replaces-left-opponent`, push the branch (CI + Vercel Preview), open a pull request that closes issue #2, and merge it to `main` once CI is green. That merge deploys Production. (Recommended: same as the last feature, keeps a review point.)
B. Commit on the branch, merge into `main` locally and push `main`. Production deploys after CI.
C. Commit and push the branch only (CI + Preview). Decide about Production later.
X. Other (please specify)

[Answer]: A. Branch + pull request (message b74550bc).

## Q2. [Release engineer] What should be checked after deploying?

Context: the new button needs an opponent away for 24 hours, so it cannot be clicked through on a fresh game.

A. A short regression check on Preview and again on Production: the app loads, `/api/health` answers, a game against the computer replies, and a friend room opens (no data left behind). The new switch relies on the CI tests. (Recommended)
B. Same as A, and also afterwards use a real game of yours whose opponent has been away for a day to try the switch on Production.
C. No Preview check; check Production only, right after the merge.
X. Other (please specify)

[Answer]: A. Regression check on Preview and Production; the switch relies on the CI tests (message b74550bc).
