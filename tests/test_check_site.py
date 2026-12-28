"""The live-site check (``scripts/check_site.py``) and the workflow that runs it."""

from __future__ import annotations

import importlib.util
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from justchess import shell

ROOT = Path(__file__).resolve().parents[1]


def _load():
    spec = importlib.util.spec_from_file_location("check_site", ROOT / "scripts" / "check_site.py")
    module = importlib.util.module_from_spec(spec)
    import sys
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


check_site = _load()


@pytest.fixture
def site():
    """A site that is well, from the real page files; a test changes ``answers`` or reads ``asked``."""
    answers = {
        "/": (200, shell.render()),
        "/static/js/app.js": (200, (ROOT / "static/js/app.js").read_text(encoding="utf-8")),
        "/static/css/app.css": (200, (ROOT / "static/css/app.css").read_text(encoding="utf-8")),
        "/api/health": (200, '{"status":"ok","database":"ok","engine":"available"}'),
        "/api/cron/maintenance": (401, "{}"),
        "/api/positions": (403, "{}"),
    }
    asked: list[str] = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            asked.append(self.path)
            answer = answers[self.path]
            status, text = answer.pop(0) if isinstance(answer, list) else answer
            body = text.encode()
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    server.answers, server.asked, server.url = answers, asked, f"http://127.0.0.1:{server.server_port}"
    try:
        yield server
    finally:
        server.shutdown()
        server.server_close()


def test_the_frequent_check_never_asks_the_app(site) -> None:
    assert check_site.run("page", site.url, retry_wait=0)
    assert site.asked == ["/", "/static/js/app.js", "/static/css/app.css"], "an /api/ request would wake the database"


def test_the_full_check_also_asks_the_server(site) -> None:
    assert check_site.run("full", site.url, retry_wait=0)
    assert {"/api/health", "/api/cron/maintenance", "/api/positions"} < set(site.asked)


@pytest.mark.parametrize("path,answer", [
    ("/", (200, "Some other page")), ("/static/js/app.js", (404, "")),
    ("/api/health", (503, '{"status":"degraded"}')), ("/api/health", (200, "not json")),
    ("/api/cron/maintenance", (200, "{}")), ("/api/positions", (404, "{}")),
])
def test_a_lasting_fault_fails_and_is_named(site, capsys, path, answer) -> None:
    site.answers[path] = answer
    assert not check_site.run("full", site.url, retry_wait=0)
    assert any(line.startswith("::error::") and path in line for line in capsys.readouterr().out.splitlines())
    assert site.asked[-1] == "/api/positions", "the other checks still run"


def test_one_hiccup_is_forgiven(site) -> None:
    site.answers["/api/health"] = [(503, "{}"), *[(200, '{"status":"ok"}')] * 2]
    assert check_site.run("full", site.url, retry_wait=0)


def test_a_slow_warm_answer_fails(site, monkeypatch) -> None:
    monkeypatch.setattr(check_site, "MAX_SECONDS", 0.0)
    assert check_site.run("page", site.url, retry_wait=0)
    assert not check_site.run("full", site.url, retry_wait=0)


def test_no_answer_and_wrong_use(site, monkeypatch) -> None:
    site.server_close()
    monkeypatch.setattr(check_site, "TIMEOUT", 1.0)
    assert not check_site.run("page", "http://127.0.0.1:9", retry_wait=0)
    assert check_site.main(["often", "https://example.org"]) == 2


def test_the_workflow_runs_the_full_check_on_its_daily_time_only() -> None:
    text = (ROOT / ".github/workflows/monitor.yml").read_text(encoding="utf-8")
    assert text.count("22 3 * * *") == 2, "the schedule and the comparison must name the same time"
    assert "&& 'full' || 'page'" in text
