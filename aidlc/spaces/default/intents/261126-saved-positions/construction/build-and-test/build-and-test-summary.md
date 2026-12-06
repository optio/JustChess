# Build and Test Summary: Saved Positions

## Build status

Build-ready. No new dependency or environment variable. The two new tables come from the additive runtime schema on SQLite and PostgreSQL; `SCHEMA_VERSION` stays 5.

## Test types

Minimal strategy (express): no extra instruction files. Tests in use:
- Python API tests (`tests/core/test_saved_positions_api.py`, 15).
- Node tests for pure client logic (`tests/js/saved.test.mjs`, 7).
- Real-Chromium browser tests (`tests/test_saved_positions_browser.py`, 4 runs).
- PostgreSQL round trip (`tests/test_postgres.py`, 1 new test, added in this stage).

## Coverage expectations

One test per requirement (FR1–FR7, NFR1–NFR6) and a happy path per new component. No line-coverage floor applies to the express scope. All 28 requirement IDs are covered (cross-unit-traceability.md).

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|-----------|--------|----------|--------|----------|--------------|---------|
| TC-suite | code-generation-plan.md § Testing Contract (scope floor) | Existing suite stays green | 501 passed, 0 failed (pytest); 242 passed (node) | test-results.md, Test runs | build-and-test | Met |
| TC-volume | code-generation-plan.md § Testing Contract (strategy) | One test per requirement, happy path per component | 28/28 IDs traced to tests | cross-unit-traceability.md | build-and-test | Met |
| TC-ci | Testing Contract / org Testing Posture (CI before merge) | CI runs tests before merge | Not applicable | The plan runs no CI Pipeline (ci-pipeline is SKIP) | n/a | N/A |
| NFR1 | requirements.md § NFR1 | Additive tables, version 5, works on SQLite and PostgreSQL | Schema-5 upgrade keeps rows (SQLite); round trip passes on PostgreSQL 17 | test_saved_positions_api.py; test_postgres.py (23 passed) | build-and-test | Met |
| NFR2 | requirements.md § NFR2 | Owner-only, unguessable ids, rate-limited, validated inputs | Foreign token 404, invalid token 403, illegal moves and long names refused | test_saved_positions_api.py (Python) | build-and-test | Met |
| NFR3 | requirements.md § NFR3 | Shared engine queue, busy refusal; watch screen says so | Busy and engine-down (503) refusals pass; the watch loop flashes the busy message | test_saved_positions_api.py (Python); message display read in static/js/app.js, not run in a browser | build-and-test | Met |
| NFR4 | requirements.md § NFR4 | Keyboard reachable, focus visible, contrast, 320–1280 px, 44 px targets | Watch flow at 320/390/1280 px with no sideways scroll and no row button under 44 px; Saved tab in keyboard tab order; global `:focus-visible`; no new colours | test_saved_positions_browser.py, test_u5/u6 (real Chromium); base.css | build-and-test | Met |
| NFR5 | requirements.md § NFR5 | Save, list, rename, delete under 1 s | Slowest 7.7 ms | test-results.md, NFR5 timing (local uvicorn) | build-and-test | Met |
| NFR6 | requirements.md § NFR6 | Each FR tested; pytest, node and CI green | pytest and node green; CI not part of this plan | test-results.md | build-and-test | Met |

## Readiness

- Build-ready: yes.
- Test-ready: yes. Every command passed and every applicable target is Met.
- Deployment-ready: yes, from a testing point of view. CI (`.github/workflows/tests.yml`) runs the same suites with PostgreSQL 17 when the branch is pushed.

## Known limitations

- NFR3: the busy message on the watch screen was checked by reading the code. No browser run had the engine busy.
- NFR5 was timed on the local server (Raspberry Pi, SQLite), not on the production setup (Vercel and Neon).
- A throwaway database from the NFR5 timing remains at `aidlc/spaces/default/intents/261126-saved-positions/.aidlc-engine/nfr5.sqlite3`. Git ignores it, and it can be deleted.
