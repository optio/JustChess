"""2026-12-26: pass-along without internet, in headless Chromium.

The server is really stopped and started again on the same port and database, so
the page, its service worker and its socket all lose it. Reuses the CDP harness of
``tests/test_game_screen.py``; skipped, with the reason, when Chromium is missing.
"""

from __future__ import annotations

import os
import subprocess
import sys

import httpx
import pytest

from tests.test_focus_and_face_to_face_browser import FOCUS_ON, _pass_along, _shot
from tests.test_game_screen import PIECE_ON, ROOT, STATUS, Page, _free_port, _wait_http, browser  # noqa: F401

TEXT = "(document.querySelector('[data-testid={testid}]')?.textContent || '')"
SUB = TEXT.format(testid="status-sub")
KEPT = ("caches.open('justchess-offline-1').then(c => c.keys()).then(k => k.map(r => new URL(r.url).pathname))"
        ".then(p => p.includes('/') && p.includes('/static/js/app.js') && p.filter(x => x.includes('/pieces/')).length === 12)")
UNSENT = "Object.keys(localStorage).filter(k => k.startsWith('justchess.passalong.')).map(k => JSON.parse(localStorage[k]).queue.length).join()"


class Server:
    """The real app on one port and database; stop() is the lost connection."""

    def __init__(self, folder) -> None:
        self.folder, self.port, self.process = folder, _free_port(), None
        self.url = f"http://127.0.0.1:{self.port}"

    def start(self) -> None:
        env = {**os.environ, "STOCKFISH_AUTO_INSTALL": "0"}
        for name in ("JUSTCHESS_ORIGIN", "JUSTCHESS_LESSONS_DIR", "JUSTCHESS_VAPID_PRIVATE_KEY", "JUSTCHESS_VAPID_KEY_FILE", "DATABASE_URL"):
            env.pop(name, None)
        script = ("import sys, uvicorn; from justchess.api import create_app; "
                  "uvicorn.run(create_app(db_path=sys.argv[1], engine_dir=sys.argv[2]), host='127.0.0.1', port=int(sys.argv[3]),"
                  " log_level='warning', timeout_graceful_shutdown=1)")
        self.process = subprocess.Popen(
            [sys.executable, "-c", script, str(self.folder / "offline.sqlite3"), str(self.folder / "engines"), str(self.port)],
            cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        _wait_http(self.url + "/", timeout=20)

    def stop(self) -> None:
        if self.process and self.process.poll() is None:
            self.process.kill()
            self.process.wait(timeout=10)


@pytest.fixture
def server(tmp_path):
    made = Server(tmp_path)
    made.start()
    try:
        yield made
    finally:
        made.stop()


def _on_line(page: Page, value: bool) -> None:
    """What the browser tells the page about the connection (navigator.onLine and its events)."""
    page.cdp.call("Network.enable", session=page.session)
    page.cdp.call("Network.emulateNetworkConditions", {"offline": not value, "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1},
                  session=page.session)


def _play(page: Page, moves: list[str], first: str = "White") -> None:
    order = ["White", "Black"] if first == "White" else ["Black", "White"]
    for ply, uci in enumerate(moves):
        page.wait(f"{STATUS}.includes('{order[ply % 2]} to move')", what=f"the turn for {uci}")
        page.move(uci)


def _server_moves(page: Page, server: Server) -> tuple[int, list[str], str]:
    code = page.js("location.pathname.split('/')[2]")
    token = page.js(f"JSON.parse(localStorage['justchess.seat.{code}']).token")
    state = httpx.get(f"{server.url}/api/rooms/{code}", headers={"X-Seat-Token": token}, timeout=10).json()
    return state["game"], [san for row in state["moveList"] for san in (row["white"], row["black"]) if san], state["mode"]


def test_pass_along_goes_on_without_the_server_and_catches_up(server, browser):
    page = Page(browser, "one device", viewport=(390, 844, True))
    _pass_along(page, server.url)
    page.wait(KEPT, what="the page kept for use without internet")
    _play(page, ["f2f3"])
    page.wait(f"{UNSENT} === '0'", what="the first move saved")

    server.stop()
    _play(page, ["e7e5", "g2g4"], first="Black")
    page.wait(f"{SUB}.includes('No internet connection')", what="the words about the connection")
    assert page.js("!document.querySelector('[data-testid=board]').classList.contains('is-reconnecting')"), "the board is not dimmed"
    _shot(page, "offline-game.png")
    page.go(page.js("location.href"))  # loaded again: page, files and game come from the device
    page.wait(f"{STATUS} === 'Pass-along: Black to move'", what="the game after a reload without a server")
    assert page.js(PIECE_ON.format(square="g4")) == "P"
    _play(page, ["d8h4"], first="Black")
    page.wait("!!document.querySelector('[data-testid=result-overlay]') || " + STATUS + ".includes('over')", what="checkmate decided on the device")
    page.wait("[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Play again' && b.getClientRects().length)", what="Play again")
    page.js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Play again' && b.getClientRects().length).click()")
    _play(page, ["e2e4"])
    page.wait(f"{STATUS} === 'Pass-along: Black to move'", what="the next game")
    assert page.js(UNSENT) == "5"

    server.start()
    page.wait(f"{UNSENT} === '0'", timeout=40, what="everything sent")
    assert _server_moves(page, server) == (2, ["e4"], "pass_along")
    page.wait(f"!{SUB}.includes('No internet')", what="the words gone")
    _play(page, ["c7c5"], first="Black")
    page.wait(f"{UNSENT} === '0' && {STATUS} === 'Pass-along: White to move'", what="on as usual")
    assert _server_moves(page, server)[1] == ["e4", "c5"]


def test_a_game_can_start_without_internet_and_gets_its_room_later(server, browser):
    page = Page(browser, "in a train", viewport=(390, 844, True))
    page.go(server.url)
    page.wait("!!document.querySelector('[data-testid=start-game]')", what="the lobby")
    page.wait(KEPT, what="the page kept for use without internet")
    server.stop()
    _on_line(page, False)
    page.wait("!document.querySelector('[data-testid=lobby-offline]').hidden", what="the offer")
    page.go(server.url)
    page.wait("document.querySelector('[data-testid=lobby-offline]')?.hidden === false", what="the offer after a reload")
    _shot(page, "offline-lobby.png")
    page.click("offline-start")
    _play(page, ["e2e4", "e7e5"])
    page.click("focus-open")
    page.wait(FOCUS_ON, what="focus mode")
    _play(page, ["g1f3"])
    page.wait(f"{STATUS} === 'Pass-along: Black to move'", what="three moves")
    _shot(page, "offline-focus.png")
    server.start()
    _on_line(page, True)
    page.wait(f"location.pathname.startsWith('/r/') && {UNSENT} === '0'", timeout=40, what="the room")
    assert page.js(FOCUS_ON), "getting a room does not leave focus mode"
    assert _server_moves(page, server) == (1, ["e4", "e5", "Nf3"], "pass_along")
    _play(page, ["b8c6"], first="Black")
    page.wait(f"{UNSENT} === '0' && {STATUS} === 'Pass-along: White to move'", what="on as usual")
    assert _server_moves(page, server)[1] == ["e4", "e5", "Nf3", "Nc6"]


def test_a_game_played_on_elsewhere_wins_with_a_notice(server, browser):
    page = Page(browser, "device one")
    _pass_along(page, server.url)
    page.wait(KEPT, what="the page kept for use without internet")
    code = page.js("location.pathname.split('/')[2]")
    token = page.js(f"JSON.parse(localStorage['justchess.seat.{code}']).token")
    server.stop()
    _play(page, ["e2e4"])
    page.wait(f"{UNSENT} === '1'", what="waiting to be sent")
    _on_line(page, False)
    server.start()
    version = httpx.get(f"{server.url}/api/rooms/{code}", headers={"X-Seat-Token": token}, timeout=10).json()["version"]
    played = httpx.post(f"{server.url}/api/rooms/{code}/moves", json={"token": token, "uci": "d2d4", "version": version},
                        headers={"X-Seat-Token": token}, timeout=10)
    assert played.status_code == 200, played.text
    _on_line(page, True)
    page.wait("document.body.textContent.includes('played on somewhere else')", timeout=40, what="the notice")
    assert page.js(PIECE_ON.format(square="d4")) == "P" and page.js(PIECE_ON.format(square="e4")) == ""
