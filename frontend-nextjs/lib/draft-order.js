"use client";

// Saves a half-filled checkout once the phone is valid, so the shop can call a
// shopper who leaves without ordering. Silent: it never affects the checkout.
import { useEffect, useRef } from "react";
import { djangoJson } from "@/lib/browser-api";
import { getOrCreateSessionKey } from "@/lib/cart-store";
import { isValidAlgerianPhone } from "@/lib/format";

const DELAY_MS = 1500;

/**
 * `active` is false while an order is being sent or once it is placed.
 * `selection` is { items } (product page) or { cart_id } (cart page).
 */
export function useDraftOrder({ active, fields, shippingType, selection }) {
  const body = active && isValidAlgerianPhone(fields.phone)
    ? JSON.stringify({
        phone: fields.phone.trim(),
        full_name: fields.name.trim(),
        shipping_type: shippingType,
        address_line: (fields.address || "").trim(),
        wilaya_id: Number(fields.wilayaId) || null,
        baladia_id: Number(fields.baladiaId) || null,
        hub_id: Number(fields.hubId) || null,
        ...selection,
      })
    : "";
  const sent = useRef("");

  useEffect(() => {
    if (!body || body === sent.current) return undefined;
    const save = () => {
      if (body === sent.current) return;
      sent.current = body;
      djangoJson("/orders/draft/", {
        method: "POST",
        body: { ...JSON.parse(body), session_key: getOrCreateSessionKey() },
        keepalive: true, // still delivered if the page is closing
      }).catch(() => { sent.current = ""; });
    };
    const timer = setTimeout(save, DELAY_MS);
    // Switching apps or closing the tab: don't wait for the delay.
    const onHide = () => { if (document.visibilityState === "hidden") save(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [body]);
}
