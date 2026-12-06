"use client";

import { useEffect } from "react";
import { syncCartCount } from "@/lib/cart-actions";

// Mounted once in the root layout: on first load, re-read the stored cart from
// Django so the badge is correct (and a converted/expired cart is forgotten).
export function CartSync() {
  useEffect(() => { syncCartCount(); }, []);
  return null;
}
