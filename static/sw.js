/*
 * JustChess service worker (U5, BR3.3). Served at /sw.js by the app with
 * Service-Worker-Allowed: / and Cache-Control: no-cache.
 *
 * fetch (2026-12-26): the pages and /static/ files open without internet, so
 *   pass-along can be played. Always the network first: with a connection the
 *   page is exactly what the server sends, and the cache is only refreshed.
 *   Every page path answers the same shell HTML, kept once. A page that came
 *   from the cache also gets its files from the cache, so versions never mix.
 *   /api/, sockets and other origins are never touched.
 * message { type: "keep-offline", files }: the page's files, kept now
 *   (static/js/offline.js), because a first visit loads before this worker runs.
 *
 * push: the payload { title, body, tag, url, code } is checked, then the
 *   notification is shown with tag "<code>:<key>" and renotify false, so a
 *   repeat (push and a local notification for the same event) replaces rather
 *   than stacks. It is always shown, also when a visible page for the room
 *   exists (a rare race: it is shown quietly then), so the browser never shows
 *   its generic "updated in the background" notice. An unreadable payload
 *   still shows a plain JustChess notification for the same reason.
 * notificationclick: focus the room's page when one is open, else open /r/<code>
 *   on this origin. A URL from the payload is never opened.
 *
 * This is a classic worker (module workers are not supported everywhere), so
 * it cannot import static/js/notify-core.js. The block between the "shared
 * with sw.js" markers is a copy of that module's block, without "export";
 * tests/js/notify-core.test.mjs fails when the two differ.
 */
"use strict";

// --- shared with sw.js (keep identical; tests/js/notify-core.test.mjs compares them) ---
function roomPath(code) {
  return typeof code === "string" && /^[A-Z0-9]{6}$/.test(code) ? `/r/${code}` : null;
}

function notificationFromPush(payload) {
  if (!payload || typeof payload !== "object") return null;
  const path = roomPath(payload.code);
  if (!path || typeof payload.title !== "string" || typeof payload.tag !== "string") return null;
  if (!payload.tag.startsWith(`${payload.code}:`)) return null;
  const url = path; // always the room page on this origin, never a URL taken from the payload
  return {
    code: payload.code,
    title: payload.title.slice(0, 60),
    options: {
      body: typeof payload.body === "string" ? payload.body.slice(0, 140) : "",
      tag: payload.tag,
      renotify: false,
      data: { url, code: payload.code },
    },
  };
}

function swDecision({ clients, code, origin }) {
  const path = roomPath(code);
  const visiblePage = (clients || []).some((client) => {
    if (!client || client.visibilityState !== "visible" || typeof client.url !== "string") return false;
    try {
      const url = new URL(client.url);
      return url.origin === origin && url.pathname === path;
    } catch {
      return false;
    }
  });
  // Always show (never trigger the browser's generic "updated in the background" notice);
  // when the room's page is visible it is a rare race, so show it quietly.
  return { show: true, silent: visiblePage };
}
// --- end shared with sw.js ---

const FALLBACK = { title: "JustChess", options: { body: "Something happened in your game.", tag: "justchess", renotify: false, data: { url: "/" } } };

function readPayload(event) {
  try {
    return event.data ? event.data.json() : null;
  } catch (error) {
    console.warn("JustChess worker: a push payload could not be read", error && error.name);
    return null;
  }
}

async function windows() {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true });
}

async function handlePush(event) {
  const note = notificationFromPush(readPayload(event));
  if (!note) {
    await self.registration.showNotification(FALLBACK.title, FALLBACK.options);
    return;
  }
  const open = await windows();
  // A resting page (live.js) has no socket: this tells it to fetch what happened.
  for (const client of open) client.postMessage({ type: "room-event", code: note.code });
  const decision = swDecision({
    clients: open.map((client) => ({ url: client.url, visibilityState: client.visibilityState })),
    code: note.code,
    origin: self.location.origin,
  });
  if (!decision.show) return;
  await self.registration.showNotification(note.title, { ...note.options, silent: decision.silent });
}

function clickPath(data) {
  if (!data) return "/";
  if (roomPath(data.code)) return roomPath(data.code);
  // a room path only (never another origin or page)
  return typeof data.url === "string" && /^\/r\/[A-Z0-9]{6}$/.test(data.url) ? data.url : "/";
}

async function focusOrOpen(data) {
  const path = clickPath(data);
  const target = new URL(path, self.location.origin);
  for (const client of await windows()) {
    try {
      if (new URL(client.url).pathname === target.pathname && typeof client.focus === "function") return client.focus();
    } catch {
      /* a client with an unreadable URL is skipped */
    }
  }
  return self.clients.openWindow(target.href);
}

// --- without internet (2026-12-26) ------------------------------------------------------

const CACHE = "justchess-offline-1";
const SHELL = "/";
const PAGE_WAIT_MS = 4000; // a connection that is there but dead: open the kept page after this
const PAGES = /^\/(?:r\/[^/]+\/?|learn(?:\/.*)?)?$/;
const cachedPages = new Set(); // client ids of pages that came from the cache

async function kept(key) {
  return (await caches.open(CACHE)).match(key, { ignoreVary: true });
}

async function keep(key, response) {
  if (response.status !== 200 || response.type !== "basic") return;
  await (await caches.open(CACHE)).put(key, response);
}

async function openPage(event) {
  const network = fetch(event.request).then((response) => {
    event.waitUntil(keep(SHELL, response.clone()).catch(() => {}));
    return response;
  });
  const late = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS));
  const answer = await Promise.race([network, late]).catch(() => null);
  if (answer) return answer;
  const page = await kept(SHELL);
  if (!page) return network;
  network.catch(() => {});
  cachedPages.add(event.resultingClientId);
  return page;
}

async function openFile(event) {
  if (cachedPages.has(event.clientId)) {
    const file = await kept(event.request);
    if (file) return file;
  }
  try {
    const response = await fetch(event.request);
    event.waitUntil(keep(event.request, response.clone()).catch(() => {}));
    return response;
  } catch (error) {
    const file = await kept(event.request);
    if (file) return file;
    throw error;
  }
}

async function keepFiles(files) {
  const missing = [];
  for (const file of [SHELL, ...files]) {
    if (typeof file === "string" && (file === SHELL || file.startsWith("/static/")) && !(await kept(file))) missing.push(file);
  }
  await Promise.all(missing.map(async (file) => keep(file, await fetch(file)).catch(() => {})));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    if (PAGES.test(url.pathname)) event.respondWith(openPage(event));
  } else if (url.pathname.startsWith("/static/")) event.respondWith(openFile(event));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "keep-offline" && Array.isArray(event.data.files)) event.waitUntil(keepFiles(event.data.files));
});

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  event.waitUntil(handlePush(event));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(focusOrOpen(event.notification.data));
});
