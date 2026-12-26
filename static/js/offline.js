/**
 * Opening JustChess without internet (2026-12-26). The service worker (static/sw.js)
 * answers the pages and files from its cache when the network does not; this module
 * registers it and tells it which files this page uses, so one visit is enough.
 *
 *   keepOffline(win)   after the page has loaded; never throws, does nothing without service workers
 *   filesInUse(win)    the page's own /static/ files, plus every piece (a lobby shows only a few)
 */

const PIECES = ["K", "Q", "R", "B", "N", "P"].flatMap((letter) => [`w${letter}`, `b${letter}`]);

export function filesInUse(win) {
  const loaded = win.performance.getEntriesByType("resource").map((entry) => new URL(entry.name, win.location.href))
    .filter((url) => url.origin === win.location.origin && url.pathname.startsWith("/static/")).map((url) => url.pathname);
  return [...new Set([...loaded, ...PIECES.map((piece) => `/static/pieces/cburnett/${piece}.svg`)])];
}

export async function keepOffline(win) {
  const workers = win.navigator.serviceWorker;
  if (!workers) return;
  try {
    if (win.document.readyState !== "complete") await new Promise((resolve) => { win.addEventListener("load", resolve, { once: true }); });
    await workers.register("/sw.js", { scope: "/" });
    const registration = await workers.ready;
    registration.active.postMessage({ type: "keep-offline", files: filesInUse(win) });
  } catch (error) {
    console.warn("JustChess: the page could not be kept for use without internet", error && error.name);
  }
}
