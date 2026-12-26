"""2026-12-26: the blunder tip stands beside the board and the danger is drawn on it, in headless Chromium.

Pass-along on one device: White's g4 allows Qh4#, then Black's g5 allows Qh5#.
Reuses the CDP harness of ``tests/test_game_screen.py``.
"""

from __future__ import annotations

import pytest

from tests.test_focus_and_face_to_face_browser import _play_alone, _shot
from tests.test_game_screen import DANGER, DIALOG_HIDDEN, PIECE_ON, STATUS, TIP_CLEAR_OF_BOARD, Page, browser, live_server  # noqa: F401
from tests.test_u1_polish_browser import _start_room

NONE = {"arrow": None, "from": None, "at": None}
SCREENS = {"phone": (390, 844, True), "small phone": (360, 640, True), "landscape": (844, 390, True),
           "laptop": (1280, 720, False), "desktop": (1440, 1000, False)}



@pytest.mark.parametrize("name", SCREENS)
def test_the_tip_is_beside_the_board_and_the_danger_on_it(live_server, browser, name):
    page = Page(browser, name, viewport=SCREENS[name])
    _start_room(page, live_server)
    page.click("pass-along-start")
    page.wait(f"{STATUS} === 'Pass-along: White to move'", what="pass-along on")
    _play_alone(page, ["f2f3", "e7e5"])
    for focus in (False, True):
        if focus:
            page.click("focus-open")
        page.move("g2g4")
        page.wait(f"!{DIALOG_HIDDEN}", what="the tip")
        assert page.js(TIP_CLEAR_OF_BOARD), f"{name}, focus mode {focus}: the tip covers the board or leaves the screen"
        assert page.js(DANGER) == {"arrow": "d8h4", "from": "d8", "at": "e1"}
        _shot(page, f"tip-{name}{'-focus' if focus else ''}.png")
        # A tap anywhere on the board is "Choose another move": the pawn goes back and nothing is selected.
        page.click("board-square-e8")
        page.wait(f"{DIALOG_HIDDEN} && {PIECE_ON.format(square='g2')} === 'P'", what="the pawn back on g2")
        assert page.js(DANGER) == NONE
        assert page.js("document.querySelectorAll('.sq.is-selected').length") == 0
    assert page.problems() == []


def test_the_far_players_tip_faces_them_and_a_hanging_piece_is_marked(live_server, browser):
    page = Page(browser, "one device", viewport=(390, 844, True))
    _start_room(page, live_server)
    page.click("pass-along-start")
    page.wait(f"{STATUS} === 'Pass-along: White to move'", what="pass-along on")
    _play_alone(page, ["e2e4", "f7f6", "d2d4"])
    page.click("focus-open")
    page.move("g7g5")
    page.wait(f"!{DIALOG_HIDDEN}", what="Black's tip")
    assert page.js(DANGER) == {"arrow": "d1h5", "from": "d1", "at": "e8"}
    assert page.js(TIP_CLEAR_OF_BOARD)
    above = page.js("document.querySelector('[data-testid=blunder-tip]').getBoundingClientRect().bottom"
                    " <= document.querySelector('[data-testid=board]').getBoundingClientRect().top")
    assert above and page.js("getComputedStyle(document.querySelector('[data-testid=blunder-tip]')).rotate") == "180deg"
    _shot(page, "tip-far-focus.png")
    page.click("blunder-cancel")
    _play_alone_from_black(page)
    page.move("d1h5")  # g6 takes the queen
    page.wait(f"!{DIALOG_HIDDEN}", what="White's tip")
    assert page.js(DANGER) == {"arrow": "g6h5", "from": "g6", "at": "h5"}
    _shot(page, "tip-hanging-focus.png")
    page.click("blunder-confirm")
    page.wait(f"{DIALOG_HIDDEN} && {STATUS}.includes('Black')", what="the queen move played anyway")
    assert page.js(DANGER) == NONE
    assert page.problems() == []


def _play_alone_from_black(page: Page) -> None:
    page.wait(f"{DIALOG_HIDDEN} && {PIECE_ON.format(square='g7')} === 'p'", what="the pawn back on g7")
    page.move("g7g6")
    page.wait(f"{STATUS}.includes('White')", what="White to move")
