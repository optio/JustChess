"""2026-12-26: upside-down far pieces in pass-along, and focus mode, in headless Chromium.

Reuses the CDP harness of ``tests/test_game_screen.py``. Skipped, with the
reason, when Chromium is missing.
"""

from __future__ import annotations

import base64
import os
from pathlib import Path

import pytest

from tests.test_game_screen import PIECE_ON, STATUS, Page, browser, live_server  # noqa: F401
from tests.test_u1_polish_browser import _key, _start_room, _two_players

ROTATE = "getComputedStyle(document.querySelector('[data-testid=board-square-{square}] img.piece:not(.piece-ghost)')).rotate"
FLIPPED = "[...document.querySelectorAll('[data-testid=board] img.piece.is-flipped')].map((img) => img.dataset.shown).sort().join('')"
HIDDEN = "document.querySelector('[data-testid={testid}]').hidden"
FOCUS_ON = "document.documentElement.classList.contains('is-focus-mode')"
SHOWN = "document.querySelector('{selector}').getClientRects().length > 0"


def _shot(page: Page, name: str) -> None:
    """Only with JUSTCHESS_SHOTS set to a folder: screenshots for a person to look at."""
    folder = os.environ.get("JUSTCHESS_SHOTS")
    if folder:
        data = page.cdp.call("Page.captureScreenshot", {"format": "png"}, session=page.session)["data"]
        Path(folder, name).write_bytes(base64.b64decode(data))


def _pass_along(page: Page, live: str) -> None:
    _start_room(page, live)
    page.js("(() => { const s = document.querySelector('[data-testid=settings-blunderWarnings]'); if (s.checked) s.click(); return true; })()")
    page.click("pass-along-start")
    page.wait(f"{STATUS} === 'Pass-along: White to move'", what="pass-along on")


def _play_alone(page: Page, moves: list[str]) -> None:
    for ply, uci in enumerate(moves):
        page.wait(f"{STATUS}.includes('{'Black' if ply % 2 else 'White'}')", what=f"the turn for {uci}")
        page.move(uci)
    page.wait(f"{STATUS}.includes('{'Black' if len(moves) % 2 else 'White'}')", what="the last move saved")


def test_pass_along_turns_the_far_players_pieces(live_server, browser):
    page = Page(browser, "one device", viewport=(390, 844, True))
    _start_room(page, live_server)
    assert page.js(FLIPPED) == "", "waiting for a friend: all pieces upright"
    page.click("pass-along-start")
    page.wait(f"{STATUS} === 'Pass-along: White to move'", what="pass-along on")
    assert page.js(FLIPPED) == "bbknnppppppppqrr"
    assert page.js(ROTATE.format(square="e7")) == "180deg"
    assert page.js(ROTATE.format(square="e2")) == "none"
    _shot(page, "pass-along-390.png")

    # Own moves are drawn at once; a refused one slides back. A turned piece must start that slide on the square it left.
    page.move("e2e4")
    page.wait(f"{STATUS} === 'Pass-along: Black to move'", what="Black to move")
    page.js("""(() => { window.__starts = []; const original = Element.prototype.animate;
      Element.prototype.animate = function (...args) { const a = original.apply(this, args);
        if (this.classList.contains('is-moving')) { a.pause(); const r = this.getBoundingClientRect(); window.__starts.push([r.left, r.top]); a.play(); } return a; };
      return true; })()""")
    page.cdp.call("Network.enable", session=page.session)
    page.cdp.call("Network.setBlockedURLs", {"urls": ["*/api/rooms/*/move"]}, session=page.session)
    start = page.js("(() => { const r = document.querySelector('[data-testid=board-square-e5]').getBoundingClientRect(); return [r.left, r.top]; })()")
    page.move("e7e5")
    page.wait("window.__starts.length === 1", what="the refused move sliding back")
    assert page.js("window.__starts[0]") == pytest.approx(start, abs=1)
    page.cdp.call("Network.setBlockedURLs", {"urls": []}, session=page.session)
    page.wait(PIECE_ON.format(square="e7") + " === 'p' && !document.querySelector('.piece.is-moving')", what="the pawn back on e7")
    page.move("e7e5")
    page.wait(f"{STATUS} === 'Pass-along: White to move'", what="White to move")
    assert page.js(ROTATE.format(square="e5")) == "180deg"

    page.click("pass-along-stop")
    page.wait(f"{STATUS}.startsWith('Waiting for your opponent')", what="waiting again")
    assert page.js(FLIPPED) == "", "back to waiting: upright again"
    problems = page.problems()
    assert len(problems) == 1 and "/moves could not reach the server" in problems[0], f"only the blocked move is logged: {problems}"


def test_the_far_players_promotion_choices_are_turned_too(live_server, browser):
    page = Page(browser, "promotion")
    _pass_along(page, live_server)
    _play_alone(page, ["g1f3", "h7h5", "f3g1", "h5h4", "g1f3", "h4h3", "f3g1", "h3g2", "g1f3"])
    page.move("g2h1")
    page.wait("!!document.querySelector('[data-testid=board-promotion]')", what="the picker")
    assert page.js("[...document.querySelectorAll('.promo img')].every((img) => getComputedStyle(img).rotate === '180deg')")
    page.click("board-promotion-queen")
    page.wait(f"{STATUS} === 'Pass-along: White to move'", what="promoted")
    assert page.js(ROTATE.format(square="h1")) == "180deg"
    assert page.problems() == []


def test_online_pieces_stay_upright(live_server, browser):
    white, black = _two_players(browser, live_server)
    for page in (white, black):
        assert page.js(FLIPPED) == ""
        assert page.problems() == []


@pytest.mark.parametrize(("width", "height"), [(360, 640), (390, 844), (768, 1024), (844, 390), (1280, 720)])
def test_focus_mode_shows_only_the_board(live_server, browser, width, height):
    page = Page(browser, f"focus {width}x{height}", viewport=(width, height, width < 1024))
    _start_room(page, live_server)
    assert page.js(HIDDEN.format(testid="focus-open")), "nothing to focus on while waiting"
    page.click("pass-along-start")
    page.wait(f"{STATUS} === 'Pass-along: White to move'", what="pass-along on")
    before = page.rect("[data-testid=board]")["width"]
    _shot(page, f"before-{width}.png")
    page.click("focus-open")
    assert page.js(FOCUS_ON)
    for selector in (".topbar", ".player-footer", ".players", ".game-actions", "[data-testid=scoresheet]", "[data-testid=score]"):
        assert not page.js(SHOWN.format(selector=selector)), f"{selector} still shows"
    box = page.js("""(() => { const b = document.querySelector('[data-testid=board]').getBoundingClientRect();
      const c = document.querySelector('[data-testid=focus-close]').getBoundingClientRect();
      const s = document.querySelector('.status').getBoundingClientRect();
      return {l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, cl: c.left, ct: c.top, cr: c.right, cb: c.bottom,
              status: s.width, scroll: document.documentElement.scrollWidth}; })()""")
    assert box["l"] >= -0.5 and box["t"] >= -0.5 and box["r"] <= width + 0.5 and box["b"] <= height + 0.5, box
    assert box["w"] >= before - 1, f"the board is not smaller than before: {before} -> {box['w']}"
    assert box["cb"] <= box["t"] + 0.5 or box["cl"] >= box["r"] - 0.5, f"the close button covers the board: {box}"
    assert box["cr"] <= width and box["cb"] - box["ct"] >= 44 and box["scroll"] <= width and box["status"] <= 1
    page.move("e2e4")
    page.wait(f"{STATUS} === 'Pass-along: Black to move'", what="moves still work")
    assert page.js(FOCUS_ON), "a move keeps focus mode"
    _shot(page, f"focus-{width}.png")
    page.click("focus-close")
    assert not page.js(FOCUS_ON)
    assert page.js("document.activeElement.dataset.testid") == "focus-open"
    assert page.js(SHOWN.format(selector=".topbar"))
    assert page.problems() == []


def test_escape_first_drops_the_selection_then_leaves_focus_mode(live_server, browser):
    page = Page(browser, "escape")
    _pass_along(page, live_server)
    page.click("focus-open")
    page.js("document.querySelector('[data-testid=board-square-e2]').focus()")
    page.click("board-square-e2")
    _key(page, "Escape")
    assert page.js(FOCUS_ON) and not page.js("!!document.querySelector('.sq.is-selected')")
    _key(page, "Escape")
    assert not page.js(FOCUS_ON)
    # Leaving the game leaves focus mode as well.
    page.click("focus-open")
    page.click("home-link")
    page.wait("!!document.querySelector('[data-testid=start-game]')", what="the lobby")
    assert not page.js(FOCUS_ON) and page.js(SHOWN.format(selector=".topbar"))
    assert page.problems() == []


def test_focus_mode_keeps_the_join_request_and_the_result(live_server, browser):
    page = Page(browser, "creator", viewport=(390, 844, True))
    _pass_along(page, live_server)
    page.click("focus-open")
    friend = Page(browser, "friend")
    friend.go(page.js("location.href"))
    page.wait(f"!{HIDDEN.format(testid='join-request-banner')}", what="the join request")
    assert page.js(SHOWN.format(selector="[data-testid=join-request-decline]"))
    _shot(page, "focus-request.png")
    page.click("join-request-decline")
    page.wait(HIDDEN.format(testid="join-request-banner"), what="the request answered")
    _play_alone(page, ["f2f3", "e7e5", "g2g4"])
    page.move("d8h4")
    page.wait(f"!{HIDDEN.format(testid='overlay')}", timeout=20, what="the result")
    assert page.js(FOCUS_ON) and page.js(SHOWN.format(selector="[data-testid=overlay]"))
    _shot(page, "focus-result.png")
    assert page.problems() == []
