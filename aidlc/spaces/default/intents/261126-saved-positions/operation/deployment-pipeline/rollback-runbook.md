# Rollback Runbook: Saved Positions

## When to roll back

- The Production smoke check fails (the app does not load, `/api/health` fails, or Training errors).
- Errors spike on `/api/positions` or `/api/rooms/*` after the release.
- Live games break (moves refused, computer games stuck) after the release.

## Fastest: Vercel instant rollback (about 1 minute)

1. Vercel dashboard → project `just-chess` → Deployments → the previous Production deployment → "Instant Rollback" (or `vercel rollback` with the authenticated CLI).
2. Check `/api/health` shows the previous version and a live game still plays.

Note: after an instant rollback, Vercel stops auto-assigning Production to new `main` pushes until a deployment is promoted again.

## Permanent: revert in git

1. `git revert -m 1 <merge commit>` on `main` (or revert the PR in GitHub) and push. CI runs, then Production deploys the reverted code.
2. Promote that deployment if an instant rollback was used before.

## Database

Nothing to do. The two tables (`saved_positions`, `room_origins`) stay and are ignored by the older code. Existing data is untouched, because `SCHEMA_VERSION` did not change. Do **not** drop the tables during a rollback: rolling forward again keeps players' saved positions.

## Escalation

The owner (sole maintainer) decides on rollback and runs it. If Vercel or Neon itself is failing, check their status pages before rolling back the app.

## After a rollback

Write down what failed, what was rolled back, and the fix, in HANDOVER.md before releasing again.
