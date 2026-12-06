# Deployment Log: The computer takes over from a player who left

All times 2026-12-06.

| Step | What happened | Evidence |
|---|---|---|
| Pre-checks | GitHub CLI signed in as the owner, Vercel CLI 65.16.0, no migration, Build and Test green | deployment-execution-questions.md |
| Clean-up | Nine screenshots of record 261115-compact-player-footer, rewritten by the local browser test run, restored to their committed version (not part of this change) | `git status` before commit |
| Secret scan | No database URL or Neon credential in the changed or new files | `git grep` over tracked and new files |
| Commit | `de7290e` "Let the computer take over when the opponent has left an online game" on `feature/computer-replaces-left-opponent` (31 paths, owner answer Q1 = A, message 2969cefe) | `git log` |
| Base check | `origin/main` had no commits the branch lacks | `git log HEAD..origin/main` empty |
| Push | Branch pushed with `60635fd` (saved-positions Production results) and `de7290e` | `git push -u origin` |
| Pull request | [#6](https://github.com/optio/JustChess/pull/6), base `main`, closes issue #2 | `gh pr create` |
| CI | `tests` passed on push (5 m 57 s) and on pull_request (4 m 24 s) | GitHub Actions runs 47690868515, 47690895377 |
| Preview | Vercel Preview built `de7290e` | Vercel check "Deployment has completed" |
| Preview check | 8/8 passed | smoke-test-results.md |
| Merge to `main` | Owner chose "Merge now and check" (message 51d57856); PR #6 merged by rebase as `c491b61`; issue #2 closed | `gh pr view 6` |
| Production | Vercel served `c491b61` within a minute of the merge | `/api/health` version |
| Production check | 8/8 passed | smoke-test-results.md |
| CI on `main` | Attempt 1 failed on the known flaky browser test `test_player_identity_browser.py::test_nickname_display_edit_draft_pending_and_validation` (pending-save timeout; it failed and passed on rerun the same way after PR #4); 531 other tests passed. Attempt 2 passed | Run 47692567769 |

## Database migration

None. `room_replacements` is created at start-up on the first request of the new deployment (additive, `IF NOT EXISTS`). The Preview already created it in the shared Neon database; older deployments ignore it.

## Rollback

See `operation/deployment-pipeline/rollback-runbook.md`: Vercel Instant Rollback or revert the merge; no database step.
