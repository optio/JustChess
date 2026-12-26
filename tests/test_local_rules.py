"""The on-device rules' fixture still says what the server's code says (see scripts/build_local_rules_fixture.py)."""

from __future__ import annotations

from scripts import build_local_rules_fixture as fixture


def test_the_fixture_matches_the_server_rules() -> None:
    assert fixture.TARGET.read_text(encoding="utf-8") == fixture.render(), (
        "the rules or the blunder check changed: run scripts/build_local_rules_fixture.py, "
        "then make static/js/local/ agree (tests/js/local-rules.test.mjs)")
