// Data that helps Meta match a visitor to an account ("advanced matching") and
// an order to an ad click. The pixel hashes the customer values before sending.
// Server twin: backend/apps/orders/meta_capi.py.
import { getCookie } from "@/lib/browser-api";
import { getOrCreateSessionKey } from "@/lib/cart-store";

const COOKIE_SECONDS = 60 * 60 * 24 * 90;

function setCookie(name, value) {
  // Same domain the pixel uses for its own cookies (".modeline.store"), so
  // there is never a second _fbc beside its one.
  const host = window.location.hostname.replace(/^www\./, "");
  const domain = /^[a-z0-9-]+\.[a-z]+$/i.test(host) ? `; domain=.${host}` : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${COOKIE_SECONDS}; samesite=lax${domain}`;
}

const letters = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Advanced matching fields for this visitor, with name and phone when known. */
export function matchingData({ name = "", phone = "" } = {}) {
  const data = { external_id: getOrCreateSessionKey(), country: "dz" };
  const digits = phone.replace(/\D/g, "").replace(/^00/, "").replace(/^0/, "213");
  const [first, ...rest] = name.trim().split(/\s+/).map(letters).filter(Boolean);
  if (digits) data.ph = digits;
  if (first) data.fn = first;
  if (rest.length) data.ln = rest.join("");
  return data;
}

/**
 * Run once on page load, before the pixel script: stores the visitor id and the
 * ad click id as cookies (Django reads them with the order), and leaves the
 * matching data where /pixels/script picks it up. Never throws.
 */
export function prepareMatching() {
  try {
    // The pixel loads late; keep the click id now, before the shopper moves on.
    const click = new URLSearchParams(window.location.search).get("fbclid");
    if (click && !getCookie("_fbc")?.endsWith(`.${click}`)) {
      setCookie("_fbc", `fb.1.${Date.now()}.${click}`);
    }
    setCookie("ml_vid", getOrCreateSessionKey());

    const last = JSON.parse(window.localStorage.getItem("bb_last_order") || "null");
    window.__metaMatch = matchingData({ name: last?.full_name, phone: last?.phone });
  } catch { /* storage blocked or old browser: the pixel just runs without it */ }
}
