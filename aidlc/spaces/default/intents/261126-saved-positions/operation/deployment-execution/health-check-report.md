# Health Check Report: Saved Positions

| Environment | Check | Result |
|-------------|-------|--------|
| Preview (`fbf534c`) | `/api/health` status, database, engine | ok, ok, available |
| Preview | New tables created at start-up on Neon | Yes: save, list and start succeeded |
| Preview | Engine (bundled Stockfish) answers computer moves and the best line | Yes |
| CI | `tests` job on the branch and the pull request | Passed (twice) |
| Production | Unchanged until pull request #4 is merged | Still on the previous deployment |

## After merging (Production)

Run within a few minutes of the merge:
1. `/api/health` answers `ok` with the merge commit's version.
2. Training shows the Saved tab. Save a position from a test game, then delete it.
3. A live game still plays (a move and a computer reply).

If any of these fail, follow `operation/deployment-pipeline/rollback-runbook.md`.
