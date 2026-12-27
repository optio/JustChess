/**
 * Whether somebody is using this page (2026-12-27): touch, mouse, wheel or keys.
 *
 *   const activity = createActivity({ win, now })
 *   activity.subscribe(fn) -> unsubscribe   fn() on every use
 *   activity.idleFor()                      ms since the last use
 *
 * An unused page lets the database sleep (live.js, screens/lobby.js).
 */
const USES = ["pointerdown", "pointermove", "touchstart", "keydown", "wheel"];

export function createActivity({ win = globalThis.window, now = Date.now } = {}) {
  const listeners = new Set();
  let last = now();
  let pointer = "";
  const used = (event) => {
    if (event.type === "pointermove") { // a redraw under a mouse that lies still is not a use
      const at = `${event.screenX},${event.screenY}`;
      if (at === pointer) return;
      pointer = at;
    }
    last = now();
    [...listeners].forEach((fn) => fn());
  };
  for (const type of USES) win.addEventListener(type, used, { capture: true, passive: true });
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    idleFor: () => now() - last,
  };
}
