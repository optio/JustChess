"""The opponent's last move stands out on the board (2026-11-23 follow-up), in headless Chromium.

The creator (White) and a friend (Black) play 1. e4: on the friend's board e2
and e4 carry the opponent ring (``is-last-opponent``, the destination also
``is-last-to``) and a pulse ring appears on e4; on the creator's own board the
same move keeps the plain tint. Reuses the CDP harness of ``tests/test_game_screen.py``.
"""

from __future__ import annotations

import base64
import os

from tests.test_game_screen import STATUS, Cdp, Page, browser, live_server  # noqa: F401

SQ = "document.querySelector('button.sq[data-square={square}]')"


def test_the_opponents_last_move_has_a_ring_and_a_pulse(live_server: str, browser: Cdp) -> None:
    creator = Page(browser, "creator")
    friend = Page(browser, "friend", viewport=(390, 844, True))
    creator.go(live_server + "/")
    creator.wait("!!document.querySelector('[data-testid=start-game]')", what="the lobby")
    creator.click("start-game")
    code = creator.wait("(location.pathname.match(/^\\/r\\/([A-Z0-9]{6})$/) || [])[1]", what="the room address")
    creator.js("(() => { const s = document.querySelector('[data-testid=settings-blunderWarnings]'); if (s.checked) s.click(); return true; })()")
    friend.go(f"{live_server}/r/{code}")
    creator.wait(f"{STATUS} === 'Your move'", what="the friend joined")
    creator.move("e2e4")
    friend.wait(f"{STATUS} === 'Your move'", what="the move reached the friend")
    friend.wait(f"!!{SQ.format(square='e4')}.querySelector('.sq-ring')", what="the arrival pulse on e4")
    for square in ("e2", "e4"):
        assert friend.js(f"{SQ.format(square=square)}.classList.contains('is-last-opponent')"), square
    assert friend.js(f"{SQ.format(square='e4')}.classList.contains('is-last-to')")
    assert not friend.js(f"{SQ.format(square='e2')}.classList.contains('is-last-to')")
    ring = friend.js(f"getComputedStyle({SQ.format(square='e4')}, '::before').boxShadow")
    assert "inset" in ring, ring
    assert creator.js(f"{SQ.format(square='e4')}.classList.contains('is-last')")
    assert not creator.js(f"{SQ.format(square='e4')}.classList.contains('is-last-opponent')"), "your own move: plain tint"
    friend.wait(f"!{SQ.format(square='e4')}.querySelector('.sq-ring')", timeout=10, what="the pulse ends")
    shot = os.environ.get("JUSTCHESS_SHOT")
    if shot:
        data = friend.cdp.call("Page.captureScreenshot", {"format": "png"}, session=friend.session)["data"]
        with open(shot, "wb") as handle:
            handle.write(base64.b64decode(data))
    for page in (creator, friend):
        assert page.problems() == [], page.problems()
