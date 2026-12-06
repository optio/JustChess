# Rollback Runbook: The computer takes over from a player who left

## When to roll back

- The Production check fails (the app does not load, `/api/health` fails, the computer does not reply, a friend room does not open).
- Errors spike on `/api/rooms/*` after the release, in particular `/join`, `/replace-opponent` or the live connection.
- Live games break (moves refused, seats mixed up, players see the wrong side) after the release.

## Fastest: Vercel instant rollback (about 1 minute)

1. Vercel dashboard → project `just-chess` → Deployments → the previous Production deployment → "Instant Rollback" (or `vercel rollback` with the authenticated CLI).
2. Check that `/api/health` shows the previous version and a live game still plays.

After an instant rollback, Vercel stops auto-assigning Production to new `main` pushes until a deployment is promoted again.

## Permanent: revert in git

1. Revert the merge on `main` (`git revert -m 1 <merge commit>`, or the PR's Revert button) and push. CI runs, then Production deploys the reverted code.
2. Promote that deployment if an instant rollback was used before.

## Database

Nothing to do. The `room_replacements` table stays and the older code ignores it. Rooms switched before the rollback stay valid stand-in rooms (the computer in seat B, mode computer), which the older code already handles: anyone with the link can still take the computer's seat. Only the "The computer is playing for you" row and the welcome-back note stop showing. Do **not** drop the table during a rollback.

## Escalation

The owner (sole maintainer) decides on rollback and runs it. If Vercel or Neon itself is failing, check their status pages before rolling back the app.

## After a rollback

Write down what failed, what was rolled back and the fix in HANDOVER.md before releasing again.
