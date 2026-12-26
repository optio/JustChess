"""The last move stands out on the board (2026-11-23, for both players 2026-12-26), in headless Chromium.

The creator (White) and a friend (Black) play 1. e4: on both boards e2 and e4
carry the ring (the destination a thicker one, ``is-last-to``) and a trail runs
from e2 to e4. Only the friend, who receives the move, also sees a pulse on e4.
Reuses the CDP harness of ``tests/test_game_screen.py``.
"""

from __future__ import annotations

import base64
import os

from tests.test_game_screen import STATUS, Cdp, Page, browser, live_server  # noqa: F401

SQ = "document.querySelector('button.sq[data-square={square}]')"


TRAIL = "document.querySelector('[data-testid=last-trail]').getAttribute('data-move')"


def test_the_last_move_has_rings_and_a_trail_for_both_players(live_server: str, browser: Cdp) -> None:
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
    assert not creator.js(f"!!{SQ.format(square='e4')}.querySelector('.sq-ring')"), "no pulse for your own move"
    for page in (creator, friend):
        page.wait(f"{TRAIL} === 'e2e4'", what="the trail from e2 to e4")
        rings = {square: page.js(f"getComputedStyle({SQ.format(square=square)}, '::before').boxShadow") for square in ("e2", "e4")}
        assert all("inset" in ring for ring in rings.values()) and rings["e2"] != rings["e4"], (page.name, rings)
        assert page.js("[...document.querySelectorAll('button.sq.is-last')].map(b => b.dataset.square).sort().join()") == "e2,e4"
    friend.wait(f"!{SQ.format(square='e4')}.querySelector('.sq-ring')", timeout=10, what="the pulse ends")
    shot = os.environ.get("JUSTCHESS_SHOT")
    if shot:
        data = friend.cdp.call("Page.captureScreenshot", {"format": "png"}, session=friend.session)["data"]
        with open(shot, "wb") as handle:
            handle.write(base64.b64decode(data))
    for page in (creator, friend):
        assert page.problems() == [], page.problems()
