# Deployment Execution Questions: The computer takes over from a player who left

## Pre-deployment checks

- GitHub CLI signed in as the repository owner; remote `origin` = `optio/JustChess`.
- Vercel CLI 65.16.0 available.
- Database migration: none. The `room_replacements` table is created at start-up (additive runtime schema, `SCHEMA_VERSION` 5), tested on SQLite and PostgreSQL 17.
- Build and Test: all green (test-results.md).
- Dependent services: Vercel and Neon unchanged. No new secret or variable.
- The branch `feature/computer-replaces-left-opponent` starts from the latest `main` and holds one unpushed commit, 60635fd (saved-positions Production results).
- Nine footer screenshots of an earlier record were rewritten by the local browser test run; they were restored, so they are not part of this change.

## Q1. [Release engineer] What goes into the commit on `feature/computer-replaces-left-opponent`?

Context: 32 changed or new paths:
- **Feature code:** `justchess/` (api, db, games, live, players, rooms, summaries), `static/js/` (api, app, pass-along, room-flow, screen-state, screens/game, view-model, your-games).
- **Tests:** new `tests/core/test_replace_left.py`; changed `tests/test_postgres.py`, `tests/js/room-flow.test.mjs`, `view-model.test.mjs`, `your-games.test.mjs`.
- **Docs:** `README.md` ("When your opponent left").
- **Workflow records:** this work's folder `aidlc/spaces/default/intents/261206-computer-replaces-leaver/`, `intents.json`, and the 9 refreshed CodeKB files from this work's code scan.

A. Everything above in one commit, then push the branch (with 60635fd) and open a pull request to `main` that closes issue #2. (Recommended: same as earlier releases.)
B. Feature code, tests and docs only. Leave the workflow records uncommitted.
X. Other (please specify)

[Answer]: A. Everything in one commit, push the branch, open a pull request (message 2969cefe).
