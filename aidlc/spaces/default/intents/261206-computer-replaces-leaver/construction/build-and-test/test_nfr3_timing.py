"""NFR3 timing check for issue #2 (Build and Test evidence, not part of the regular suite).

Measures the "Play the computer instead" route on the local stack (SQLite, fake UCI
engine) over 30 fresh rooms and checks the 95th percentile is under 1 s. The
computer's first move is not part of the measured time: the route answers before
the computer plays (its reply is asked for in the background).

Run: DATABASE_URL= uv run --frozen pytest -q -s -p no:warnings \
  aidlc/spaces/default/intents/261206-computer-replaces-leaver/construction/build-and-test/test_nfr3_timing.py
"""

from __future__ import annotations

import statistics
import time

from tests.core.test_replace_left import http_game, replace_http
from tests.fakes.computer_api import computer_client, computer_clock  # noqa: F401

RUNS = 30
P95_LIMIT_S = 1.0


def test_nfr3_the_switch_answers_within_one_second_at_p95(computer_client, computer_clock):  # noqa: F811
    client = computer_client(["--delay", "0.05"])
    timings = []
    for index in range(RUNS):
        code, token_a, token_b = http_game(client, computer_clock)
        stays = token_b if index % 2 else token_a  # both seats: with and without the seat swap
        started = time.perf_counter()
        answer = replace_http(client, code, stays)
        timings.append(time.perf_counter() - started)
        assert answer.status_code == 200, answer.text
    timings.sort()
    p95 = timings[int(0.95 * len(timings)) - 1]
    print(f"\nNFR3 switch timing over {RUNS} runs: median {statistics.median(timings) * 1000:.1f} ms, "
          f"p95 {p95 * 1000:.1f} ms, max {timings[-1] * 1000:.1f} ms")
    assert p95 < P95_LIMIT_S
