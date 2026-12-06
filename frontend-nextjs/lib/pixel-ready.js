// Runs pixel calls once /pixels/script has initialised the pixels. Calls made
// earlier (e.g. ViewContent on a product page, before the lazily loaded
// pixels exist) are queued and flushed in order on "pixels:ready", so they
// land after init + PageView instead of being dropped as on the static site.
const pending = [];
let listening = false;

function flush() {
  for (const fn of pending.splice(0)) {
    try { fn(); } catch { /* a pixel error must never break the page */ }
  }
}

export function whenPixelsReady(fn) {
  if (typeof window === "undefined") return;
  if (window.__pixelsReady) {
    try { fn(); } catch { /* ignore */ }
    return;
  }
  pending.push(fn);
  if (!listening) {
    listening = true;
    window.addEventListener("pixels:ready", flush);
  }
}
