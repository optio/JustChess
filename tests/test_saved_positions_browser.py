"""Saved positions in headless Chromium (2026-11-26, intent saved-positions).

Uses the computer test server of ``tests/test_u4_computer_browser.py`` (fake UCI
engine, each reply 0.8 s). A player saves the position of a computer game, finds
it under Training → Saved, plays it against the computer and goes back to the
saved position, renames and deletes it; and watches the computer play both
sides, pauses, steps, sees the best line and takes over a side
(FR1.1, FR1.3, FR3.1, FR3.3, FR3.4, FR4.1, FR5.1-FR5.3, FR7.1-FR7.3, NFR4).
"""

from __future__ import annotations

import time

import pytest

from tests.test_game_screen import STATUS, Cdp, Page, browser  # noqa: F401
from tests.test_u4_computer_browser import _start_against_computer, computer_server  # noqa: F401

VISIBLE = "(() => {{ const n = document.querySelector('[data-testid={testid}]'); return !!n && !n.hidden && !n.closest('[hidden]'); }})()"
TEXT = "(document.querySelector('[data-testid={testid}]')?.textContent || '')"
PLIES = "[...document.querySelectorAll('[data-testid=scoresheet-rows] td.move')].filter((c) => c.textContent.trim()).length"
ROWS = "document.querySelectorAll('[data-testid=hub-rows] li').length"


def _click_row_action(page: Page, key: str) -> None:
    page.wait(f"!!document.querySelector('[data-testid^=hub-action-][data-testid$=-{key}]')", what=f"the {key} action")
    page.js(f"(() => {{ document.querySelector('[data-testid^=hub-action-][data-testid$=-{key}]').click(); return true; }})()")


def _save_a_computer_position(page: Page, server: str) -> None:
    _start_against_computer(page, server)
    page.wait(f"{STATUS} === 'Your move'", what="white to move")
    page.move("e2e4")
    page.wait(f"{PLIES} === 2 && {STATUS} === 'Your move'", what="the computer's reply")
    assert page.js(VISIBLE.format(testid="save-position"))
    page.click("save-position")
    page.wait(f"{TEXT.format(testid='save-notice')}.startsWith('Position saved. Find it in Training')", what="the save notice")


def _open_saved_from_the_notice(page: Page) -> None:
    page.click("save-notice-link")
    page.wait("location.pathname === '/learn/saved'", what="the Saved tab address")
    page.wait("document.querySelector('[data-testid=hub-tab-saved]')?.getAttribute('aria-selected') === 'true'", what="the Saved tab")
    page.wait(f"{ROWS} === 1", what="one saved position")


def test_save_play_the_computer_reset_rename_and_delete(computer_server: str, browser: Cdp) -> None:
    page = Page(browser, "saved positions")
    _save_a_computer_position(page, computer_server)
    _open_saved_from_the_notice(page)
    assert "White to move" in page.js("document.querySelector('.hub-row-subtitle').textContent")

    _click_row_action(page, "computer")
    page.wait("document.querySelector('[data-testid=saved-start-dialog]')?.open", what="the start dialog")
    assert page.js("document.querySelector('[data-testid=saved-colour-white]').checked"), "the saving colour is recommended"
    assert "recommended" in page.js("document.querySelector('label[for=saved-colour-white]').textContent")
    page.click("saved-level-beginner")
    page.click("saved-start-go")
    page.wait("/^\\/r\\/[A-Z0-9]{6}$/.test(location.pathname)", what="the new game")
    page.wait(f"{PLIES} === 2 && {STATUS} === 'Your move'", what="the saved position on the board")
    assert page.js(TEXT.format(testid="origin-label")).startswith("From saved: Move 2, White to move")
    page.js("(() => { const s = document.querySelector('[data-testid=settings-blunderWarnings]'); if (s.checked) s.click(); return true; })()")
    page.move("d2d4")
    page.wait(f"{PLIES} === 4 && {STATUS} === 'Your move'", what="the computer's next reply")
    page.click("reset-position")
    page.wait(VISIBLE.format(testid="reset-confirm"), what="the reset confirm")
    page.click("reset-confirm-yes")
    page.wait(f"{PLIES} === 2", what="back at the saved position")

    page.go(computer_server + "/learn/saved")
    page.wait(f"{ROWS} === 1", what="the saved list")
    _click_row_action(page, "rename")
    page.wait("document.querySelector('[data-testid=saved-rename-dialog]')?.open", what="the rename dialog")
    page.js("(() => { const f = document.querySelector('[data-testid=saved-rename-field]'); f.value = 'Open centre'; return true; })()")
    page.click("saved-rename-save")
    page.wait("document.querySelector('.hub-row-title')?.textContent === 'Open centre'", what="the new name")

    _click_row_action(page, "delete")
    page.wait("document.querySelector('[data-testid=saved-delete-dialog]')?.open", what="the delete dialog")
    page.click("saved-delete-cancel")
    assert page.js(ROWS) == 1, "Keep it keeps the position"
    _click_row_action(page, "delete")
    page.wait("document.querySelector('[data-testid=saved-delete-dialog]')?.open", what="the delete dialog again")
    page.click("saved-delete-confirm")
    page.wait(f"{ROWS} === 0 && {TEXT.format(testid='hub-summary')}.startsWith('No saved positions yet')", what="the empty list")
    assert page.problems() == []


@pytest.mark.parametrize("width", [320, 390, 1280])
def test_watch_the_computer_pause_step_and_take_over(computer_server: str, browser: Cdp, width: int) -> None:
    page = Page(browser, f"watch {width}", viewport=(width, 844 if width < 1000 else 900, width < 1000))
    _save_a_computer_position(page, computer_server)
    _open_saved_from_the_notice(page)
    _click_row_action(page, "watch")
    page.wait("document.querySelector('[data-testid=saved-start-dialog]')?.open", what="the watch dialog")
    assert not page.js("!!document.querySelector('[data-testid=saved-colour-choices]')"), "watching asks only the level"
    page.click("saved-start-go")
    page.wait("/^\\/r\\/[A-Z0-9]{6}$/.test(location.pathname)", what="the watch game")
    page.wait(VISIBLE.format(testid="watch-panel"), what="the watch panel")
    page.wait(f"{TEXT.format(testid='status-text')}.includes('The computer plays both sides')", what="the watch status")
    line = TEXT.format(testid="best-line")
    page.wait(f"{line}.startsWith(\"Computer's best line: \") && !{line}.includes('working')", what="the best line")
    page.wait(f"{PLIES} >= 4", timeout=25, what="the computer playing both sides")
    page.click("watch-pause")
    page.wait(f"{TEXT.format(testid='watch-pause')} === 'Resume' && !document.querySelector('[data-testid=watch-step]').disabled",
              what="paused, Step enabled")
    time.sleep(1.5)  # a move already asked for may still land
    paused_at = page.js(PLIES)
    time.sleep(4)
    assert page.js(PLIES) == paused_at, "no moves while paused"
    page.wait(f"!{line}.includes('working')", what="the paused position's best line")
    paused_line = page.js(line)
    page.click("watch-step")
    page.wait(f"{PLIES} === {paused_at + 1}", what="exactly one step")
    # PR #4 review: the line must follow the new board, never stay on the previous position's
    page.wait(f"{line}.startsWith(\"Computer's best line: \") && !{line}.includes('working') && {line} !== {paused_line!r}",
              what="the best line for the stepped position")
    turn = page.js("document.querySelector('[data-testid=status-sub]').textContent.includes('White to move') ? 'white' : 'black'")
    page.click(f"take-over-{turn}")
    page.wait(f"!{VISIBLE.format(testid='watch-panel')}", what="the watch panel closes")
    page.wait(f"{STATUS} === 'Your move'", what="the player's move after taking over")
    assert page.js("document.documentElement.scrollWidth <= window.innerWidth + 1"), "no sideways scrolling"
    small = page.js("[...document.querySelectorAll('[data-testid=saved-row] button')].filter((b) => !b.closest('[hidden]') && b.getBoundingClientRect().height < 44).length")
    assert small == 0
    assert page.problems() == []
