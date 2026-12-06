# Health Check Report: Saved Positions

| Environment | Check | Result |
|-------------|-------|--------|
| Preview (`fbf534c`) | `/api/health` status, database, engine | ok, ok, available |
| Preview | New tables created at start-up on Neon | Yes: save, list and start succeeded |
| Preview | Engine (bundled Stockfish) answers computer moves and the best line | Yes |
| CI | `tests` job on the branch and the pull request | Passed (twice) |
| Production | Unchanged until pull request #4 is merged | Merged 2026-12-06 as `86ab5db` (rebase, 3 commits) |

## After merging (Production)

Run within a few minutes of the merge:
1. `/api/health` answers `ok` with the merge commit's version.
2. Training shows the Saved tab. Save a position from a test game, then delete it.
3. A live game still plays (a move and a computer reply).

If any of these fail, follow `operation/deployment-pipeline/rollback-runbook.md`.

## Production results (2026-12-06, after the merge)

| # | Check | Result |
|---|-------|--------|
| 1 | `/api/health` | Passed: `ok`, database ok, engine available, version `86ab5db` |
| 2 | Saved tab served; save, list, delete a position from a test game | Passed: Saved tab scripts served; position saved (201), listed, deleted (200) and gone from the list; each call under 0.2 s |
| 3 | Live game: a move and a computer reply | Passed: e2e4 accepted, computer replied c7c6 (game E1J86M) |
| - | `GET /api/positions` without a player token (new monitor check) | Passed: 403 |

Checks 2 and 3 used the API with a fresh test player, not a browser. Production went live right after the merge, before the `tests` run on `main` finished (it passed), so the expected one-off 404 monitor failure is unlikely. Test data (one player, game E1J86M) is left in the shared database for the daily cleanup.

Before the merge, one `tests` run on the last commit failed in the nickname editor browser test (`test_nickname_display_edit_draft_pending_and_validation`), unrelated to saved positions; the other run on the same commit and a rerun both passed, so it is treated as a timing flake.
