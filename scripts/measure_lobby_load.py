"""Measure how long the lobby takes to appear in headless Chromium.

Usage: uv run python scripts/measure_lobby_load.py [URL] [--runs N]

Each run opens the page in a fresh browser context (empty cache), waits for
the lobby's "Start a game" button, then opens it once more in the same context
(warm cache). For a protected Preview set VERCEL_AUTOMATION_BYPASS_SECRET.
It prints the time to the button and the slowest requests, read
from the page's own Navigation and Resource Timing entries.
"""
import argparse
import os
import re
import shutil
import subprocess
import tempfile
import time

from websockets.sync.client import connect

import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from tests.test_game_screen import Cdp, Page, _chromium  # noqa: E402

READY = "!!document.querySelector('[data-testid=start-game]')"
REPORT = """(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const res = performance.getEntriesByType('resource').map(r => ({
    url: r.name.replace(location.origin, ''), start: Math.round(r.startTime),
    end: Math.round(r.responseEnd), cached: r.transferSize === 0 }));
  return { nav: ['redirectEnd','fetchStart','connectEnd','requestStart','responseStart','responseEnd','domInteractive']
             .map(k => k + '=' + Math.round(nav[k])).join(' '), ttfb: Math.round(nav.responseStart), dcl: Math.round(nav.domContentLoadedEventEnd),
           load: Math.round(nav.loadEventEnd), res };
})()"""


def run(cdp, url, label, page=None):
    if page is None:
        page = Page(cdp, label)
        bypass = os.environ.get("VERCEL_AUTOMATION_BYPASS_SECRET")
        if bypass:  # a protected Preview: send Vercel's bypass header (never printed)
            cdp.call("Network.enable", session=page.session)
            cdp.call("Network.setExtraHTTPHeaders", {"headers": {"x-vercel-protection-bypass": bypass}},
                     session=page.session)
    t0 = time.monotonic()
    page.go(url)
    page.wait(READY, timeout=60, what="the lobby")
    ready = (time.monotonic() - t0) * 1000
    time.sleep(1.5)  # let late requests (your games, analytics) finish
    report = page.js(REPORT)
    res = report["res"]
    print(f"{label}: lobby={ready:.0f}ms ttfb={report['ttfb']} dcl={report['dcl']} load={report['load']} "
          f"requests={len(res)} from-cache={sum(r['cached'] for r in res)}")
    print("  page:", report["nav"])
    print("  longest requests:")
    for r in sorted(res, key=lambda r: r["start"] - r["end"])[:8]:
        print(f"    {r['start']:5d}-{r['end']:5d}ms ({r['end'] - r['start']:4d}ms) {r['url']}")
    return page


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="https://just-chess.vercel.app/")
    parser.add_argument("--runs", type=int, default=2)
    args = parser.parse_args()
    binary = _chromium() or shutil.which("chromium")
    with tempfile.TemporaryDirectory() as profile:
        proc = subprocess.Popen([binary, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={profile}",
                                 "--no-first-run", "--disable-gpu", "about:blank"],
                                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        try:
            ws_url = None
            while ws_url is None:
                m = re.search(r"DevTools listening on (ws://\S+)", proc.stderr.readline())
                ws_url = m and m.group(1)
            with connect(ws_url, max_size=None) as ws:
                cdp = Cdp(ws)
                for i in range(args.runs):
                    page = run(cdp, args.url, f"run {i + 1} empty cache")
                    run(cdp, args.url, f"run {i + 1} warm cache ", page)
        finally:
            proc.kill()


if __name__ == "__main__":
    main()
