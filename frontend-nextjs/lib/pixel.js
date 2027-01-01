// Meta Pixel events — ported 1:1 from static-frontend/js/pixel.js (same event
// names, payloads and eventID formats, so dedup with server-side CAPI keeps
// working). Calls made before /pixels/script has loaded are queued
// (lib/pixel-ready.js); if the Meta pixel is off, they do nothing.
import { matchingData } from "@/lib/meta-match";
import { whenPixelsReady } from "@/lib/pixel-ready";

const safe = (...args) => whenPixelsReady(() => typeof window.fbq === "function" && window.fbq(...args));

// Unique per-call ID — lets Meta dedupe this browser event against a
// server-side (Conversions API) event carrying the same eventID.
function genEventId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function trackViewContent({ id, name, category, price }) {
  safe("track", "ViewContent", {
    content_ids: [String(id)],
    content_name: name,
    content_category: category || "",
    value: price,
    currency: "DZD",
    content_type: "product",
  }, { eventID: genEventId("vc") });
}

export function trackAddToCart({ id, name, price, qty = 1 }) {
  safe("track", "AddToCart", {
    content_ids: [String(id)],
    content_name: name,
    value: price * qty,
    currency: "DZD",
    num_items: qty,
    content_type: "product",
  }, { eventID: genEventId("atc") });
}

export function trackInitiateCheckout({ items, total }) {
  safe("track", "InitiateCheckout", {
    content_ids: items.map((i) => String(i.productId)),
    value: total,
    num_items: items.reduce((s, i) => s + i.qty, 0),
    currency: "DZD",
    content_type: "product",
  }, { eventID: genEventId("ic") });
}

// The buyer's name and phone are only known after init. Meta documents matching
// data on init only, so it is passed through a second init. The pixel hashes it.
function identify(customer) {
  whenPixelsReady(() => {
    if (window.__metaPixelId) window.fbq?.("init", window.__metaPixelId, matchingData(customer));
  });
}

/** A shopper left a valid phone. The server sends the same event (same id). */
export function trackLead({ leadId, contentIds, value, numItems, customer }) {
  identify(customer);
  safe("track", "Lead", {
    content_ids: contentIds,
    value,
    num_items: numItems,
    currency: "DZD",
    content_type: "product",
  }, { eventID: `lead_${leadId}` });
}

// Orders already tracked in this page's lifetime — guards against a Purchase
// event firing twice for the same order.
const purchaseTracked = new Set();

export function trackPurchase({ orderId, items, total, customer }) {
  const key = String(orderId);
  if (purchaseTracked.has(key)) return;
  purchaseTracked.add(key);

  identify(customer);

  safe("track", "Purchase", {
    content_ids: items.map((i) => String(i.productId)),
    order_id: key,
    value: total,
    num_items: items.reduce((s, i) => s + i.qty, 0),
    currency: "DZD",
    content_type: "product",
  }, { eventID: `purchase_${key}` });
}
