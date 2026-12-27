"""2026-12-27: pages nobody uses let the database sleep, in headless Chromium.

A game page in the background or unused drops its socket and connects again when it is
used; pass-along has no socket at all; and a player who was away is offered notifications.
The two waits are shortened with a gameplay file. Reuses the CDP harness of
``tests/test_game_screen.py``; skipped, with the reason, when Chromium is missing.
"""

from __future__ import annotations

import time

import pytest

from tests.test_focus_and_face_to_face_browser import _pass_along, _shot
from tests.test_game_screen import PIECE_ON, STATUS, Cdp, Page, browser, live_server  # noqa: F401
from tests.test_u1_polish_browser import _start_room

SHOWN = "!!document.querySelector('[data-testid={0}]') && !document.querySelector('[data-testid={0}]').closest('[hidden]')"
NOTICES = "document.querySelector('.notices')?.textContent || ''"
SOCKETS = """
  window.__sockets = [];
  window.WebSocket = class extends WebSocket { constructor(...a) { super(...a); window.__sockets.push(this); } };
  window.__open = () => window.__sockets.filter((s) => s.readyState < 2).length;
  window.__show = (visible) => {
    Object.defineProperty(document, 'hidden', {configurable: true, get: () => !visible});
    Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => visible ? 'visible' : 'hidden'});
    document.dispatchEvent(new Event('visibilitychange'));
  };
"""


@pytest.fixture(autouse=True)
def short_waits(tmp_path, monkeypatch):
    """Before live_server starts: it hands its environment to the server."""
    settings = tmp_path / "gameplay.yaml"
    settings.write_text("client:\n  hidden_pause_seconds: 1\n  idle_pause_seconds: 4\n", encoding="utf-8")
    monkeypatch.setenv("JUSTCHESS_GAMEPLAY_FILE", str(settings))


def _page(browser: Cdp, name: str, live: str, permission: str | None = None, **options) -> Page:
    page = Page(browser, name, **options)
    page.cdp.call("Page.addScriptToEvaluateOnNewDocument", {"source": SOCKETS}, session=page.session)
    if permission:
        page.cdp.call("Browser.setPermission", {"permission": {"name": "notifications"}, "setting": permission,
                                                "origin": live, "browserContextId": page.context})
    return page


def _two_players(live: str, browser: Cdp, permission: str = "prompt") -> tuple[Page, Page]:
    creator = _page(browser, "creator (phone 390 px)", live, permission, viewport=(390, 844, True))
    friend = _page(browser, "friend", live)
    code = _start_room(creator, live)
    friend.go(f"{live}/r/{code}")
    friend.wait(f"{STATUS} === 'Waiting for White to move'", what="the friend seated as Black")
    creator.wait(f"{STATUS} === 'Your move'", what="the creator to move")
    return creator, friend


def _use(page: Page) -> None:
    page.js("window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Shift'}))")


def test_a_game_page_rests_in_the_background_and_shows_the_move_it_missed(live_server, browser):
    creator, friend = _two_players(live_server, browser)
    creator.move("e2e4")
    friend.wait(f"{STATUS} === 'Your move'", what="Black to move")
    creator.js("window.__show(false)")
    creator.wait("window.__open() === 0", what="the background page without a socket")
    assert creator.status() == "Paused"
    friend.move("e7e5")
    friend.wait(f"{STATUS} === 'Waiting for White to move'", what="Black's move saved")
    time.sleep(0.5)
    assert creator.js(PIECE_ON.format(square="e5")) == "", "nothing arrives at a resting page"
    creator.js("window.__show(true)")
    creator.wait(f"{STATUS} === 'Your move' && {PIECE_ON.format(square='e5')} === 'p'", what="the missed move")
    creator.wait(SHOWN.format("notifications-turn-on"), what="the notifications reminder")
    _shot(creator, "reminder.png")
    # Closed for this game: the next time away says nothing.
    creator.click("notice-dismiss")
    creator.wait(f"!({SHOWN.format('notifications-turn-on')})", what="the reminder closed")
    creator.js("window.__show(false)")
    creator.wait("window.__open() === 0", what="resting again")
    creator.js("window.__show(true)")
    creator.wait(f"{STATUS} === 'Your move'", what="back again")
    assert not creator.js(SHOWN.format("notifications-turn-on"))
    assert creator.problems() == []


def test_an_unused_page_rests_and_a_tap_wakes_it(live_server, browser):
    creator, friend = _two_players(live_server, browser)
    creator.wait(f"{STATUS} === 'Paused'", what="the unused page at rest")
    assert creator.js("window.__open()") == 0
    _shot(creator, "paused.png")
    _use(creator)
    creator.wait(f"{STATUS} === 'Your move'", what="awake after a tap")
    creator.move("e2e4")
    _use(friend)
    friend.wait(f"{STATUS} === 'Your move'", what="the move at the friend's page, awake too")


def test_the_reminder_turns_notifications_on(live_server, browser):
    creator, _ = _two_players(live_server, browser, permission="granted")
    creator.js("window.__show(false)")
    creator.wait("window.__open() === 0", what="resting")
    creator.js("window.__show(true)")
    creator.wait(SHOWN.format("notifications-turn-on"), what="the reminder")
    creator.click("notifications-turn-on")
    creator.wait("document.querySelector('[data-testid=settings-notifications]').checked", what="the setting on")
    creator.wait(f"!({SHOWN.format('notifications-turn-on')})", what="the reminder gone")


def test_blocked_notifications_are_explained_once(live_server, browser):
    creator, _ = _two_players(live_server, browser, permission="denied")
    creator.js("window.__show(false)")
    creator.wait("window.__open() === 0", what="resting")
    creator.js("window.__show(true)")
    creator.wait(f"({NOTICES}).includes('Notifications are blocked')", what="how to allow them")
    assert not creator.js(SHOWN.format("notifications-turn-on")), "a page can't ask again"
    creator.click("notice-dismiss")
    creator.wait(f"!({NOTICES}).includes('blocked')", what="closed")


def test_pass_along_has_no_socket_until_its_link_is_shared(live_server, browser):
    page = _page(browser, "one device", live_server, viewport=(390, 844, True))
    _pass_along(page, live_server)
    page.wait("window.__open() === 0", what="pass-along without a socket")
    made = page.js("window.__sockets.length")
    page.move("e2e4")
    page.wait(f"{STATUS} === 'Pass-along: Black to move'", what="Black to move")
    time.sleep(5)  # longer than both waits: it never says Paused
    assert page.status() == "Pass-along: Black to move"
    assert page.js("window.__sockets.length") == made

    # A friend who has the link anyway: the request shows with the next move.
    friend = _page(browser, "friend", live_server)
    friend.go(page.js("location.href"))
    friend.wait(f"{STATUS}.includes('Waiting for the creator to accept')", what="the request sent")
    page.move("e7e5")
    page.wait("!document.querySelector('[data-testid=join-request-banner]').hidden", what="the request with the next move")
    page.wait("window.__open() === 1", what="a socket while somebody asks")
    page.click("join-request-decline")
    page.wait("window.__open() === 0", what="no socket after the answer")
    page.click("share")
    page.wait("window.__open() === 1", what="a socket once the link is shared")
    assert page.problems() == []


def test_a_quiet_pass_along_page_that_lost_its_seat_goes_on_watching(live_server, browser):
    """The seat goes to another device by a link made in another tab: this page hears nothing until its next move."""
    page = _page(browser, "one device", live_server)
    _pass_along(page, live_server)
    page.wait("window.__open() === 0", what="pass-along without a socket")
    taken = page.js("""(async () => {
      const code = location.pathname.slice(3);
      const { createSeatStore } = await import('/static/js/seat-store.js');
      const post = async (path, body) => (await fetch(`/api/rooms/${code}/${path}`,
        {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)})).json();
      const { continueToken } = await post('continue-link', {token: createSeatStore().get(code).token});
      return (await post('continue', {continueToken})).token;
    })()""")
    assert taken
    page.move("e2e4")
    page.wait("window.__open() === 1", what="a socket for the page that only watches now")
    page.wait(f"{PIECE_ON.format(square='e2')} === 'P' && {PIECE_ON.format(square='e4')} === ''", what="the server's board")


def test_a_lobby_nobody_uses_stops_asking(live_server, browser):
    page = _page(browser, "lobby", live_server)
    page.cdp.call("Page.addScriptToEvaluateOnNewDocument", {"source": """
      const now = Date.now, every = window.setInterval, ask = window.fetch;
      window.__ahead = 0;
      Date.now = () => now() + window.__ahead;
      window.setInterval = (fn, ms, ...rest) => { if (ms === 60000) window.__tick = fn; return every(fn, ms, ...rest); };
      window.__asked = 0;
      window.fetch = (url, ...rest) => { if (String(url).includes('summaries')) window.__asked += 1; return ask(url, ...rest); };
    """}, session=page.session)
    _start_room(page, live_server)
    page.go(live_server + "/")
    page.wait("window.__asked > 0 && !!window.__tick", what="the first list")
    time.sleep(0.5)
    asked = page.js("window.__asked")
    page.js("(window.__ahead = 40000, window.__tick(), true)")
    assert page.js("window.__asked") == asked, "nobody used the lobby"
    _use(page)
    page.wait(f"window.__asked === {asked + 1}", what="the list again on the first use")
    time.sleep(0.5)
    page.js("(window.__ahead = 80000, true)")
    _use(page)
    page.js("(window.__tick(), true)")
    assert page.js("window.__asked") == asked + 2, "a lobby in use keeps refreshing"
