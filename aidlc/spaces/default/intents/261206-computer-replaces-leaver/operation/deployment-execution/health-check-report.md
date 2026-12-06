# Health Check Report: The computer takes over from a player who left

## Preview (commit `de7290e`)

| Signal | Expected | Actual | Status |
|---|---|---|---|
| `/api/health` status | `ok` | `ok` | Healthy |
| Database | `ok` | `ok` (shared Neon) | Healthy |
| Engine | `available` | `available` | Healthy |
| Version | `de7290e` | `de7290e` | Healthy |
| Computer reply time | Within the usual few seconds | About 2 s at beginner level | Healthy |
| New route answers | 403 for a stranger, 409 while nobody left | 403, 409 | Healthy |

Verdict: **Healthy.** Ready for Production once the owner merges PR #6.

## Production (commit `c491b61`)

| Signal | Expected | Actual | Status |
|---|---|---|---|
| `/api/health` status | `ok` | `ok` | Healthy |
| Database | `ok` | `ok` (production Neon) | Healthy |
| Engine | `available` | `available` | Healthy |
| Version | `c491b61` | `c491b61` | Healthy |
| Computer reply time | Within the usual few seconds | About 2 s at beginner level | Healthy |
| New route answers | 403 for a stranger, 409 while nobody left | 403, 409 | Healthy |
| CI on `main` | Green | Green on attempt 2 (attempt 1: known flaky nickname browser test) | Healthy |

Verdict: **Healthy.** No rollback needed.
