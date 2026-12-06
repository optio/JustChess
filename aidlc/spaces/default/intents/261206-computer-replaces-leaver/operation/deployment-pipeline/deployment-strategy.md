# Deployment Strategy: The computer takes over from a player who left

## Strategy

Recreate through Vercel's atomic deployments: each deployment is immutable and the Production alias moves to the new one in one step. No blue/green or canary layer: one Vercel project, one Production alias, and an additive feature.

## Gates

1. **CI**: the `tests` job passes on the pushed branch (Python with PostgreSQL 17 and Chrome, plus Node).
2. **Preview regression check** (Q2), on the Preview URL (behind Vercel authentication):
   - `/api/health` answers `ok`.
   - The home page and the JavaScript files load, including `static/js/view-model.js` with the "Play the computer instead" text.
   - A game against the computer: one move, the computer replies.
   - A friend room opens and shows its share link.
   - No data left behind beyond housekeeping rooms that age out through the daily cleanup; nothing destructive on the shared database.
3. **Pull request**: CI green on the PR (it closes issue #2), then the owner merges it into `main`.
4. **Production**: Vercel deploys `main`. Then the same regression check on Production.

The switch itself (button, seat move, uncounted game, take-back) is not clicked through on Preview or Production: it only appears after the opponent has been away 24 hours. It is covered by the local and CI tests (SQLite, PostgreSQL 17, Node, browser regression).

## Database

Expand only: one new runtime table, no change to existing tables, `SCHEMA_VERSION` unchanged. Old deployments ignore the new table, so rollback needs no database step.

## Deployment window

Any time the owner can watch the Production check (about 5 minutes).

## Security notes

- No new secret or permission. The new route needs a seat token of the room (403 otherwise) and refuses unless the opponent has left (409). Only token hashes are stored in `room_replacements`; no token is logged.
- The check writes only ordinary rooms to the shared database; nothing destructive runs on Preview.
