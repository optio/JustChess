# JustChess — Handover and Remaining Work

Last updated: 2026-12-28. Keep this file limited to outstanding work and what the next person must know; remove finished work. How the app behaves and is configured is in `README.md`; finished work is in the git history, the pull requests and `aidlc/spaces/default/intents/`. The long version of this file, with the history up to 2026-12-27, is in commit `18f3c68`.

## Current state

Everything built so far is merged to `main` and live on https://justchess.mijnesite.be. No development work and no AI-DLC workflow is open. Latest: offline pass-along (PR #11, confirmed by the owner on their phone) and pages that rest to save Neon compute, with a notifications reminder (PR #12, not yet confirmed on a phone).

## For the owner

- **Neon (100 CU-hours a month):** set the compute maximum to 0.25 CU, and look at the usage graph a few days after 2026-12-27 to see what PR #12 saves.
- **Separate Preview database:** Preview and Production share one database and push key, so a Preview can damage real games. Create a Neon branch `preview`, then `vercel env rm DATABASE_URL preview` and `vercel env add DATABASE_URL preview` (paste the direct URL at the hidden prompt). After that, try a Preview: sockets and reconnect, moves between two devices, training pages, and 401 from the cron route.
- **Production monitor is off** (switched off on GitHub on 2026-12-11; nothing checks Production on a schedule). `monitor.yml` now has a cheap check every 30 minutes that leaves the database asleep, and a full check once a day (README "Monitoring"). Switch it on under Actions → monitor → Enable workflow. Neither schedule has run on GitHub yet: use "Run workflow" once after enabling it.
- **Vercel Deployment Checks:** require the job `tests` before a Production deployment.
- **On a real phone:** the resting pages and the reminder, and a push notification with the tab closed.
- **Piece license:** the cburnett pieces are shown as CC BY-SA 3.0; the source also offers GPLv2+ (`static/ASSETS.md`).

## Known limits and small follow-ups

- Resting pages: a page left open and unused shows new moves only after a tap, unless notifications are on. A page in use still writes presence every 5 s (2,160 statements an hour).
- Pass-along listens for join requests only when its link was shared from that tab; otherwise a request shows with the next move or on return to the page.
- Offline pass-along: a room waiting for a friend cannot be switched to pass-along while offline; the same offline game open in two tabs can make two rooms or lose the older tab's moves.
- If a player moves within about a second of the opponent joining, "<colour> is away" can stay until the next update (seen on 2026-11-15; cosmetic).
- Housekeeping lapses join requests without telling open pages (the page's own countdown hides the banner).
- Malformed trusted-proxy headers share the proxy's rate window; join-request status polling has no rate cap; engine and endgame limits are checked before some body and 404 checks.
- No test for a disconnect during an endgame (the shared cancellation helper is tested).
- Deprecation warnings from python-chess (asyncio policy) and websockets (legacy API) remain.

## Working on it

- **Python** through `uv run --frozen`; **JavaScript** tests with `node --test tests/js/`. Tests use temporary databases, never normal data. Browser tests need Chromium and skip without it; the external Web Push test normally skips.
- **PostgreSQL tests** need a disposable server and `JUSTCHESS_TEST_DATABASE_URL`, e.g. `postgresql://postgres@127.0.0.1:55439/justchess_test`; each test makes and drops its own schema. CI (`tests.yml`) runs everything on PostgreSQL 17.
- A browser test rewrites the screenshots in `aidlc/spaces/default/intents/261115-compact-player-footer`; restore them before committing.
- **Rules live twice:** a rule or snapshot change in `justchess/games.py` or `justchess/analysis.py` must also go into `static/js/local/`. `tests/test_local_rules.py` and `tests/js/local-rules.test.mjs` fail otherwise; rebuild the fixture with `scripts/build_local_rules_fixture.py`.
- **Sending changes:** after `Services.mutate` use `hub.broadcast(code, notified=True)`; the transaction has already told the other instances.
- A cold start of the app touches the database, so any `/api/` request can wake Neon.
- New runtime tables are added with `CREATE TABLE IF NOT EXISTS` and leave the schema version alone.
- Gameplay numbers live in `gameplay.yaml`.

## Deployment

- A merge to `main` deploys to Production (Vercel project `just-chess`, region `fra1`; Neon in `eu-central-1`, direct URL, not the pooler). Commit, push or merge only when the owner asks.
- `prepare_vercel_stockfish.py` bundles the checksum-verified Stockfish and its GPLv3 license at build time.
- `DATABASE_URL`, `JUSTCHESS_VAPID_PRIVATE_KEY` and `CRON_SECRET` are Vercel secrets. Never show or commit them, and do not read the local `.env` (mode 0600) for testing. Keep the existing VAPID key: a new one ends every push subscription.
- Rollback: `aidlc/spaces/default/intents/261206-computer-replaces-leaver/operation/deployment-pipeline/rollback-runbook.md`.
