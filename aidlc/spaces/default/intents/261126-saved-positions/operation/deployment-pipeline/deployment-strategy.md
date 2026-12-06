# Deployment Strategy: Saved Positions

## Strategy

Recreate through Vercel's own atomic deployments: each deployment is immutable, and the Production alias moves to the new one in one step. No blue/green or canary layer: one Vercel project and one Production alias, and the feature is additive.

## Gates

1. **CI** — the `tests` job passes on the pushed branch (Python with PostgreSQL 17 and Chrome, plus Node).
2. **Preview smoke check** (Q2) on the Preview URL. Use a fresh browser profile, not your real player:
   - Start a game against the computer, make two moves, press "Save position", and follow the notice's link to Training → Saved.
   - The row shows the automatic name. Start "Play the computer" from it: the board is the saved one. Make a move, then "Back to the saved position" puts the saved board back.
   - Open "Watch the computer": moves come every few seconds and the best line appears.
   - Delete the saved position (confirm the dialog). The list is empty.
   - Clean up: the test player and its rooms are housekeeping data. Deleting the positions in the app is enough; the rooms age out through the daily cleanup.
3. **Pull request** — CI green on the PR, then the owner merges it into `main`.
4. **Production** — Vercel aliases the new deployment after the `tests` check (Deployment Checks) or immediately where it is not enabled. Then a Production smoke: `/api/health` answers with the new version, and Training shows the Saved tab.

## Database

Expand only: two new tables, no change to existing tables, `SCHEMA_VERSION` unchanged. Old deployments ignore the new tables, so rollback needs no database step.

## Deployment window

Any time the owner can watch the Production smoke check (about 5 minutes).

## Security notes

- No new secret or permission. Position routes require the player's own token; other players get 404 and invalid tokens 403 (tested).
- The Preview smoke check writes rows to the shared production database (HANDOVER.md). They are deleted in step 2. No destructive check runs on Preview.
