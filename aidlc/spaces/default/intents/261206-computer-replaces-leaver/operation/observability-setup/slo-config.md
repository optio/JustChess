# SLO Configuration: The computer takes over from a player who left

The existing SLOs apply unchanged (record 261115-compact-player-footer/operation/observability-setup/slo-config.md). This work adds no monitor step (Q1 = no change, message 723c18bf) and one requirement-level target.

| SLO | SLI | Target (30-day rolling window) | Change |
|---|---|---|---|
| Availability | Share of scheduled monitor runs that pass all steps | ≥ 99% (≤ 14 failed runs ≈ 7.2 h) | Unchanged; the new route is not part of the monitor |
| Move delivery | Time for a move to reach the opponent | 95% within 2 s | Unchanged; the switch is broadcast through the same live path (NFR3) |
| Switch responsiveness (NFR3) | Response time of `POST /replace-opponent` | 95% within 1 s, excluding the computer's first move | Not measured continuously (no client telemetry, by design). Baseline: p95 10.9 ms locally (build-and-test/test-results.md); about 0.12 s warm on Production (observability-setup-questions.md) |

Alert threshold: any failed monitor run (well below the 15 failures that would breach 99%). The new route has no alert of its own; its failures show in the Vercel function logs (log-queries.md).
