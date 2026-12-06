"""Issue #7: the app shell is rendered once, and on Vercel the CDN serves the same HTML."""

from __future__ import annotations

import json
import time
from pathlib import Path

from fastapi.testclient import TestClient

import stockfish_install
from justchess import shell
from justchess.api import create_app
from tests.test_game_screen import Cdp, Page, browser, live_server  # noqa: F401

ROOT = Path(__file__).resolve().parents[1]


def client_for(tmp_path, monkeypatch):
    monkeypatch.setattr(stockfish_install, "ensure_stockfish", lambda *_: stockfish_install.EngineResult(error="off"))
    return TestClient(create_app(db_path=tmp_path / "shell.sqlite3", engine_dir=tmp_path / "engine"))


def test_page_routes_answer_the_shell_the_build_writes(tmp_path, monkeypatch):
    with client_for(tmp_path, monkeypatch) as client:
        expected = shell.render(version=client.app.state.version)
        for path in ("/", "/r/ABC123", "/learn", "/learn/italian", "/learn/tactics/forks", "/learn/endgames/k1"):
            answer = client.get(path)
            assert answer.status_code == 200 and answer.headers["content-type"].startswith("text/html")
            assert answer.text == expected, f"{path} answers the same HTML as the CDN copy"
    target = tmp_path / "app-shell.html"
    monkeypatch.setenv("JUSTCHESS_VERSION", client.app.state.version)
    shell.main(["--write", str(target)])
    assert target.read_text(encoding="utf-8") == expected
    assert 'id="gameplay-config"' in expected and "Version <span" in expected


def test_vercel_serves_the_page_paths_from_the_cdn_shell():
    config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
    assert config["installCommand"].endswith("python -m justchess.shell --write static/app-shell.html")
    assert config["installCommand"].index("justchess.version --write") < config["installCommand"].index("justchess.shell")
    rewrites = {rule["source"]: rule["destination"] for rule in config["rewrites"]}
    assert rewrites == {path: "/static/app-shell.html" for path in ("/", "/r/:code", "/learn", "/learn/:path*")}
    assert "static/app-shell.html" in (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
    pyproject = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    assert "[tool.vercel.fastapi.static]\ncdn = true" in pyproject


SLOW_PLAYER = """
(() => {
  const real = window.fetch.bind(window);
  window.__playerCalls = 0;
  window.fetch = (url, options) => {
    if (String(url).startsWith('/api/player/')) {
      window.__playerCalls += 1;
      return new Promise(done => setTimeout(done, 2500)).then(() => real(url, options));
    }
    return real(url, options);
  };
})();
"""


def test_lobby_shows_before_the_player_check_answers(live_server: str, browser: Cdp) -> None:
    page = Page(browser, "slow player check")
    browser.call("Page.addScriptToEvaluateOnNewDocument", {"source": SLOW_PLAYER}, session=page.session)
    started = time.monotonic()
    page.go(live_server + "/")
    page.wait("!!document.querySelector('[data-testid=start-game]')", timeout=10, what="the lobby")
    assert time.monotonic() - started < 2.0, "the lobby did not wait for the slow player check"
    assert page.js("window.__playerCalls") >= 1
    page.click("start-game")
    page.wait("location.pathname.startsWith('/r/')", timeout=15, what="the new room after the player check")
    token = page.js("JSON.parse(localStorage.getItem('justchess.player.v1') || '{}').token || ''")
    assert token, "the player was created before the room"
    assert not page.problems()
