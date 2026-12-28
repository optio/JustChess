"""Is the live site up? Used by ``.github/workflows/monitor.yml``; standard library only.

    python scripts/check_site.py page https://example.org    the page and its main files
    python scripts/check_site.py full https://example.org    also the server, database and engine

``page`` asks only for files that Vercel serves without starting the app, so the
database can stay asleep: Neon bills the time it is awake, and even a refused
request wakes it when the app has to start. It cannot see a broken app or
database; ``full`` does, and wakes both. Exit code 1 when a check fails.
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass

TRIES = 2  # one retry absorbs a cold start or a hiccup; a second failure counts
RETRY_WAIT = 20.0
TIMEOUT = 30.0
MAX_SECONDS = 2.0  # the target for a warm request


@dataclass
class Answer:
    status: int  # 0: no answer
    text: str
    seconds: float


def get(url: str) -> Answer:
    started = time.monotonic()
    request = urllib.request.Request(url, headers={"User-Agent": "site-check"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            status, body = response.status, response.read()
    except urllib.error.HTTPError as error:
        status, body = error.code, error.read()
    except OSError as error:
        status, body = 0, str(error).encode()
    return Answer(status, body.decode("utf-8", "replace"), time.monotonic() - started)


def _is_healthy(answer: Answer) -> bool:
    try:
        return answer.status == 200 and json.loads(answer.text).get("status") == "ok"
    except (ValueError, AttributeError):
        return False


def _fast(answer: Answer) -> bool:
    return answer.seconds <= MAX_SECONDS


Check = tuple[str, str, Callable[[Answer], bool]]

PAGE: list[Check] = [
    ("the page", "/", lambda a: a.status == 200 and "Loading JustChess" in a.text),
    ("the page's program", "/static/js/app.js", lambda a: a.status == 200 and "startApp" in a.text),
    ("the page's style", "/static/css/app.css", lambda a: a.status == 200 and ".notice" in a.text),
]

FULL: list[Check] = [
    *PAGE,
    ("server, database and engine", "/api/health", _is_healthy),
    ("a warm answer in time", "/api/health", lambda a: _is_healthy(a) and _fast(a)),
    ("the cron route refuses strangers", "/api/cron/maintenance", lambda a: a.status == 401),
    ("saved positions refuse strangers, in time", "/api/positions", lambda a: a.status == 403 and _fast(a)),
]

CHECKS = {"page": PAGE, "full": FULL}


def run(mode: str, site: str, retry_wait: float = RETRY_WAIT) -> bool:
    """Run every check, also after a failure, so one run names everything that is wrong."""
    all_good = True
    for name, path, is_good in CHECKS[mode]:
        for attempt in range(1, TRIES + 1):
            answer = get(site.rstrip("/") + path)
            good = is_good(answer)
            print(f"{'ok  ' if good else 'FAIL'} {name}: {path} answered {answer.status or 'nothing'} in {answer.seconds:.2f} s")
            if good:
                break
            if attempt < TRIES:
                time.sleep(retry_wait)
        else:
            print(f"::error::{name}: {path} answered {answer.status or 'nothing'} in {answer.seconds:.2f} s")
            all_good = False
    return all_good


def main(arguments: list[str]) -> int:
    if len(arguments) != 2 or arguments[0] not in CHECKS or not arguments[1].startswith(("https://", "http://")):
        print("usage: check_site.py page|full https://site", file=sys.stderr)
        return 2
    return 0 if run(*arguments) else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
