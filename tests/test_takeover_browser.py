"""A watcher asks to play and a seated player hands over a seat, in headless Chromium (2026-11-23 follow-up).

The case seen on Production: a friend joined, then opened the game again in
another browser, which only watches. Here the creator (White) and a friend
(Black) play 1. e4; a third page opens the invite link and is told plainly it
watches. It asks to play; the creator answers "Give them Black (replaces your
opponent)"; the third page is seated as Black and the old friend page watches.
The old friend page then asks in turn and the creator hands over its own seat
with "I'll watch" (the "switch" choice is covered over HTTP in
``tests/core/test_takeover_api.py``). Reuses the CDP harness of
``tests/test_game_screen.py``; skipped, with the reason, when Chromium is missing.
"""

from __future__ import annotations

from tests.test_game_screen import STATUS, Cdp, Page, browser, live_server  # noqa: F401

VISIBLE = "!document.querySelector('[data-testid={testid}]').hidden"
TEXT = "(document.querySelector('[data-testid={testid}]')?.textContent || '')"
NOTICES = "document.querySelector('[data-testid=notices]')?.textContent || ''"


def test_a_watcher_asks_to_play_and_takes_over_a_seat(live_server: str, browser: Cdp) -> None:
    creator = Page(browser, "creator (desktop)")
    friend = Page(browser, "friend (first browser)", viewport=(390, 844, True))
    watcher = Page(browser, "friend (second browser)", viewport=(390, 844, True))

    creator.go(live_server + "/")
    creator.wait("!!document.querySelector('[data-testid=start-game]')", what="the lobby")
    creator.click("start-game")
    code = creator.wait("(location.pathname.match(/^\\/r\\/([A-Z0-9]{6})$/) || [])[1]", what="the room address")
    creator.js("(() => { const s = document.querySelector('[data-testid=settings-blunderWarnings]'); if (s.checked) s.click(); return true; })()")
    friend.go(f"{live_server}/r/{code}")
    creator.wait(f"{STATUS} === 'Your move'", what="the friend joined")
    creator.move("e2e4")
    friend.wait(f"{STATUS} === 'Your move'", what="the friend to move as Black")

    watcher.go(f"{live_server}/r/{code}")
    watcher.wait(f"{STATUS} === \"You're watching\"", what="the watcher is told it watches")
    assert watcher.js(TEXT.format(testid="status-sub")) == "White played e4. Black to move.", watcher.js(TEXT.format(testid="status-sub"))
    assert watcher.js(VISIBLE.format(testid="takeover-ask"))
    watcher.click("takeover-ask")
    watcher.wait(f"{TEXT.format(testid='takeover-line')}.startsWith('Asked to play')", what="the waiting line")
    assert not watcher.js(VISIBLE.format(testid="takeover-ask")), "no second ask while waiting"

    for page in (creator, friend):
        page.wait(VISIBLE.format(testid="join-request-banner"), what=f"the banner for {page.name}")
    assert creator.js(TEXT.format(testid="join-request-text")).startswith("Someone watching wants to play.")
    assert creator.js(TEXT.format(testid="join-request-opponent")) == "Give them Black (replaces your opponent)"
    assert creator.js(TEXT.format(testid="join-request-switch")) == "Give them White, I'll play Black"
    assert creator.js(TEXT.format(testid="join-request-watch")) == "Give them White, I'll watch"
    assert not creator.js(VISIBLE.format(testid="join-request-accept")), "no plain Accept for a takeover"
    assert friend.js(TEXT.format(testid="join-request-opponent")) == "Give them White (replaces your opponent)"
    creator.click("join-request-opponent")

    watcher.wait(f"{STATUS} === 'Your move'", timeout=20, what="the watcher seated as Black")
    assert "You play Black" in watcher.js(TEXT.format(testid="players"))
    friend.wait(f"{STATUS} === \"You're watching\"", what="the old friend page now watches")
    friend.wait(f"({NOTICES}).includes('given to someone else')", what="the old friend page is told why")
    creator.wait("document.querySelector('[data-testid=join-request-banner]').hidden", what="the creator's banner gone")
    watcher.move("e7e5")
    creator.wait(f"{STATUS} === 'Your move'", what="the creator plays on against the new Black")

    # The third choice: the creator hands over its own seat and watches.
    friend.click("takeover-ask")
    creator.wait(VISIBLE.format(testid="join-request-banner"), what="the second request")
    creator.click("join-request-watch")
    creator.wait(f"{STATUS} === \"You're watching\"", timeout=20, what="the creator now watches")
    creator.wait(f"({NOTICES}).includes('You gave your seat away')", what="the creator is told it gave its seat")
    friend.wait(f"{STATUS} === 'Your move'", timeout=20, what="the friend now plays White")
    assert "You play White" in friend.js(TEXT.format(testid="players"))
    for page in (creator, friend, watcher):
        assert page.problems() == [], f"{page.name} logged errors: {page.problems()}"
