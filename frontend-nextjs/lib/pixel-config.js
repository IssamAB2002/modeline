import "server-only";

// Pixel IDs come from the environment, read on every request (never baked in
// at build time), so changing the production variable and restarting the
// container is enough; no rebuild needed.
//
//   META_PIXEL_ID    same variable Django's Conversions API reads
//                    (backend/backend/settings.py), so browser and server
//                    events go to the same pixel and dedupe by eventID.
//   TIKTOK_PIXEL_ID
//
// Unset or empty: falls back to the defaults below (only a fallback for local
// and unconfigured runs; production should always set its own value).
// "off": that pixel is not loaded at all (useful for test orders).
// Anything that isn't a valid ID is treated as "off", so a bad value can
// never be injected into the page.

const DEFAULT_META_PIXEL_ID = "1948360885861491";
const DEFAULT_TIKTOK_PIXEL_ID = "D9GCMJRC77UBS5FSLDU0";

const warned = new Set();

function readId(name, fallback, pattern) {
  const raw = (process.env[name] || "").trim();
  if (!raw) return fallback;
  if (raw.toLowerCase() === "off") return null;
  if (pattern.test(raw)) return raw;
  if (!warned.has(name)) {
    warned.add(name);
    console.warn(`[pixels] ${name} is not a valid pixel ID; that pixel is disabled.`);
  }
  return null;
}

/** { meta, tiktok }: each an ID string, or null when disabled. */
export function pixelIds() {
  return {
    meta: readId("META_PIXEL_ID", DEFAULT_META_PIXEL_ID, /^\d{5,20}$/),
    tiktok: readId("TIKTOK_PIXEL_ID", DEFAULT_TIKTOK_PIXEL_ID, /^[A-Z0-9]{8,32}$/i),
  };
}
