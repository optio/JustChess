# Build and Test Summary: The computer takes over from a player who left

## Build status

Success. No compile step; the locked environment (`uv sync --frozen`) runs unchanged. No new setting, no migration (`SCHEMA_VERSION` stays 5). See `build-instructions.md`.

## Test types

Minimal strategy (express): requirement-driven unit and API tests written in the code step, plus the existing suites. No extra instruction files were generated for Minimal. Added here: one timing check for NFR3 (`test_nfr3_timing.py`).

| Type | Where | Result |
|---|---|---|
| Unit and API (Python, SQLite) | `tests/core/test_replace_left.py` + full suite | 476 passed, 20 skipped |
| Client (Node) | `tests/js/` | 246 passed |
| PostgreSQL 17 | `tests/test_postgres.py` (disposable container) | 24 passed |
| Browser (real Chromium, Playwright) | `tests/*_browser.py` | 43 passed (regression only, see limits) |
| Timing (NFR3) | `test_nfr3_timing.py` | p95 10.9 ms (target 1 s) |

## Coverage expectations

No coverage floor applies to the express plan. Every requirement has at least one test (`cross-unit-traceability.md`).

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| TC-suite-green | Testing Contract (scope floor) | Existing suite stays green | All suites green | `test-results.md` | build-and-test | Met |
| TC-minimal-volume | Testing Contract (strategy) | One test per requirement | All FR/NFR traced to tests | `cross-unit-traceability.md` | build-and-test | Met |
| TC-ci | Testing Contract | CI before merge | Not an express obligation | — | — | N/A (the plan runs no CI Pipeline) |
| NFR1 | requirements.md | One transaction, SQLite and PostgreSQL 17 | Matches on both | `tests/test_postgres.py` | build-and-test | Met |
| NFR2 | requirements.md | 503, room unchanged | As expected | test_f | build-and-test | Met |
| NFR3-switch | requirements.md | p95 < 1 s locally | 10.9 ms | `test_nfr3_timing.py` | build-and-test | Met |
| NFR3-live | requirements.md | Within the 2 s live SLO | Broadcast in the same request | test_j | build-and-test | Met |
| NFR4 | requirements.md | Token rules | As expected | test_a, test_e_k, test_g | build-and-test | Met |
| NFR5 | requirements.md | No core schema change | Version 5, additive table | schema test | build-and-test | Met |
| NFR6 | requirements.md | Accessible button and announcement | Checked in Node only | `tests/js/view-model.test.mjs` | build-and-test | Unverified in a real browser |

## Readiness

- **Build-ready:** yes.
- **Test-ready:** yes; every command passed.
- **Deployment-ready:** yes, with the browser limit below in view. CI will rerun everything, browser and PostgreSQL included, on the pull request.

## Known limits

- The new "Play the computer instead" button, the level dialog with its new wording and the switch announcement were checked in Node, not in a real browser. No browser test opens a room whose opponent left.
- After "Stop the computer", or once a new game starts, the friend who left no longer sees "The computer is playing for you" in "Your games" (as planned).
- `unit-test-instructions.md` names `JUSTCHESS_TEST_POSTGRES_URL`; the suite reads `JUSTCHESS_TEST_DATABASE_URL`. `build-instructions.md` gives the right name.
