# Deployment Execution Questions: Saved Positions

## Pre-deployment checks

- GitHub CLI signed in as the repository owner; remote `origin` = `optio/JustChess`.
- Vercel CLI 65.16.0 signed in to the owner's account.
- Database migration: none. The two tables are created at start-up (additive runtime schema, `SCHEMA_VERSION` 5), tested on SQLite and PostgreSQL 17.
- Build and Test: all green (test-results.md).
- Dependent services: Vercel and Neon unchanged. No new secret or variable.

## Q1. [Release engineer] What goes into the commit on `feature/saved-positions`?

Context: the branch holds the feature plus related workflow records. All 40 changed or new files:
- **Feature code:** `justchess/` (api, db, engine, games, rooms, summaries, new saved.py), `static/js/` (api, app, computer, screens/game, training/hub, training/hub-tabs, view-model, your-games, new training/saved.js), `static/css/` (app, training).
- **Tests:** new test_saved_positions_api.py, saved.test.mjs, test_saved_positions_browser.py; changed test_summaries.py, fake_uci.py, test_postgres.py, test_u5 and test_u6 browser tests.
- **Docs:** README.md, HANDOVER.md.
- **Workflow records:** this intent's folder, `intents.json`, the 9 refreshed CodeKB files (from this work's code scan), and the earlier footer intent's audit file.

A. Everything above in one commit, then push the branch and open a pull request to `main`. (Recommended: the earlier commits also include their AI-DLC records.)
B. Feature code, tests and docs only. Leave the workflow records uncommitted.
X. Other (please specify)

[Answer]: A. Everything in one commit, push the branch, open a pull request (message 6311c499).
