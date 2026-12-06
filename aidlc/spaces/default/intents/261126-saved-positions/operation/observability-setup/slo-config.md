# SLO Configuration: Saved Positions

The existing SLOs apply unchanged (record 261115-compact-player-footer/operation/observability-setup/slo-config.md). Saved positions adds one input and one requirement-level target.

| SLO | SLI | Target (30-day rolling window) | Change |
|-----|-----|--------------------------------|--------|
| Availability | Share of scheduled monitor runs that pass all steps | ≥ 99% (≤ 14 failed runs ≈ 7.2 h) | The saved-positions route step is now part of every run |
| Move delivery | Time for a move to reach the opponent | 95% within 2 s | Unchanged |
| Saved-positions responsiveness (NFR5) | Save, list, rename, delete response time | Under 1 s | Not measured continuously (no client telemetry, by design). Baseline: slowest 7.7 ms locally (build-and-test/test-results.md). The monitor's 2 s limit on `/api/positions` catches a gross regression. |

Alert threshold: any failed monitor run (well below the 15 failures that would breach 99%).
