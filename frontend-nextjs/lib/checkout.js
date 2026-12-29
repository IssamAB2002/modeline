"use client";

// Checkout logic shared by the cart page and (Phase 5) the product page's
// quick-order form. Ported from static cart-page.js / order-form.js.
import { useEffect, useState } from "react";
import { djangoJson } from "@/lib/browser-api";
import { clearCartIdentity } from "@/lib/cart-store";
import { isValidAlgerianPhone } from "@/lib/format";
import { trackPurchase } from "@/lib/pixel";
import { trackPurchase as ttPurchase } from "@/lib/tiktok";

// Used when a wilaya has no usable price: unset, or under MIN_DELIVERY_DA
// (a data error, same limit as backend/apps/shop/delivery.py).
const MIN_DELIVERY_DA = 350;
const HOME_FALLBACK_DA = 700;
const DESK_FALLBACK_DA = 450;

/** Shipping price for a wilaya, or null when no wilaya is selected yet (summary shows "—"). */
export function shippingPrice(wilaya, shippingType) {
  if (!wilaya) return null;
  const desk = shippingType === "desk";
  const price = parseFloat(desk ? wilaya.shipping_price_desk_da : wilaya.shipping_price_home_da);
  if (price >= MIN_DELIVERY_DA) return price;
  return desk ? DESK_FALLBACK_DA : HOME_FALLBACK_DA;
}

/** Cart lines in the shape the pixel helpers expect (static cart.js item shape). */
export const pixelItems = (items) =>
  (items || []).map((item) => ({ productId: item.product, qty: item.quantity }));

export const cartSubtotal = (items) =>
  (items || []).reduce((sum, item) => sum + (parseFloat(item.line_total) || 0), 0);

const asList = (data) => (Array.isArray(data) ? data : data?.results || []);

/**
 * Hub option text: the Arabic part of the name only, e.g.
 * "Hub Tizi Ouzou 15 مكتب تيزي وزو" -> "مكتب تيزي وزو". The full French+Arabic
 * name (plus district) was too wide for phones. Falls back to the full name when
 * there is no Arabic text, so an option is never blank. The order sends hub_id,
 * so this is display only.
 */
export function hubLabel(hub) {
  const name = (hub.name || "").trim();
  const start = name.search(/[؀-ۿ]/);
  return (start > 0 ? name.slice(start).trim() : name) || name;
}

/**
 * Wilaya list, plus baladias and hubs for the selected wilaya.
 * `loading` is true while the selected wilaya's baladias/hubs load.
 */
export function useDeliveryAreas(wilayaId) {
  const [wilayas, setWilayas] = useState([]);
  const [areas, setAreas] = useState({ wilayaId: "", baladias: [], hubs: [] });

  useEffect(() => {
    let live = true;
    djangoJson("/shop/wilayas/")
      .then((data) => { if (live) setWilayas(asList(data)); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!wilayaId) return undefined;
    let live = true;
    const id = encodeURIComponent(wilayaId);
    Promise.all([
      djangoJson(`/shop/baladias/?wilaya_id=${id}`).catch(() => []),
      djangoJson(`/shop/hubs/?wilaya_id=${id}`).catch(() => []),
    ]).then(([baladias, hubs]) => {
      if (live) setAreas({ wilayaId, baladias: asList(baladias), hubs: asList(hubs) });
    });
    return () => { live = false; };
  }, [wilayaId]);

  const current = wilayaId && areas.wilayaId === wilayaId;
  return {
    wilayas,
    wilaya: wilayas.find((w) => String(w.id) === String(wilayaId)) || null,
    baladias: current ? areas.baladias : [],
    hubs: current ? areas.hubs : [],
    loading: Boolean(wilayaId) && !current,
  };
}

/**
 * Static's validation order and messages. Returns an error string or "".
 * The product page's quick-order form has no address field (as static), so
 * it passes requireAddress: false. Django treats address_line as optional.
 */
export function validateDelivery({ name, phone, wilayaId, baladiaId, hubId, address = "" }, shippingType, { requireAddress = true } = {}) {
  if (name.trim().length < 2) return "يُرجى إدخال الاسم الكامل (حرفان على الأقل).";
  if (!phone.trim()) return "يُرجى إدخال رقم الهاتف.";
  if (!isValidAlgerianPhone(phone)) return "يُرجى إدخال رقم هاتف جزائري صحيح (مثال: 0781612093).";
  if (!wilayaId) return "يُرجى اختيار الولاية.";
  if (shippingType === "home") {
    if (!baladiaId) return "يُرجى اختيار البلدية.";
    if (requireAddress && !address.trim()) return "يُرجى إدخال العنوان التفصيلي.";
  } else if (!hubId) {
    return "يُرجى اختيار مكتب التوصيل.";
  }
  return "";
}

/** First readable message from a Django error body ({detail} or {field: [msg]}). */
export function orderErrorMessage(error) {
  if (!error?.status) return "حدث خطأ في الاتصال، يُرجى المحاولة مجدداً.";
  const data = error.data;
  if (data?.detail) return String(data.detail);
  const first = data && typeof data === "object" ? Object.values(data)[0] : null;
  const message = Array.isArray(first) ? first[0] : first;
  return typeof message === "string" && message ? message : "حدث خطأ، يُرجى المحاولة مجدداً.";
}

/**
 * POST the order. On success: store bb_last_order, fire Purchase once
 * (eventID purchase_<order_number>), and forget the cart (unless keepCart: the
 * order came from a one-off cart, not the shopper's). Throws Django errors.
 */
export async function submitOrder({ cartId, items, shippingType, fields, wilaya, baladias, shipping, keepCart = false }) {
  const home = shippingType === "home";
  const baladia = baladias.find((b) => String(b.id) === String(fields.baladiaId));
  const order = await djangoJson("/orders/", {
    method: "POST",
    body: {
      cart_id: cartId,
      shipping_da: shipping,
      shipping_type: shippingType,
      full_name: fields.name.trim(),
      phone: fields.phone.trim(),
      city: wilaya?.name_ar || "",
      baladia: home ? baladia?.name_ar || "" : "",
      address_line: home ? (fields.address || "").trim() : "",
      notes: (fields.notes || "").trim(),
      wilaya_id: Number(fields.wilayaId) || null,
      baladia_id: home ? Number(fields.baladiaId) || null : null,
      hub_id: home ? null : Number(fields.hubId) || null,
    },
  });

  try { window.localStorage.setItem("bb_last_order", JSON.stringify(order)); } catch { /* storage full/blocked */ }
  const purchase = {
    orderId: order.order_number,
    items: pixelItems(items),
    total: parseFloat(order.grand_total_da ?? cartSubtotal(items) + shipping),
  };
  trackPurchase({ ...purchase, customer: { name: order.full_name, phone: order.phone } });
  ttPurchase(purchase);
  if (!keepCart) clearCartIdentity();
  return order;
}
