"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addLine } from "@/lib/cart-actions";
import { useToast } from "@/components/toast";
import { trackAddToCart } from "@/lib/pixel";
import { trackAddToCart as ttAddToCart } from "@/lib/tiktok";

/**
 * Card hover button "أضف للسلة". Same rule as the static shop/home: add one
 * unit with no size/colour, toast, fire AddToCart, then go to the cart after
 * 1.8 s. It sits inside the card link, so the click must not follow the link.
 * redirect={false} (product-page related grid, as static): toast only, stay on the page.
 */
export function QuickAddButton({ id, name, price, redirect = true }) {
  const router = useRouter();
  const showToast = useToast();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function onClick(event) {
    event.preventDefault();
    event.stopPropagation();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await addLine(id, 1);
      const payload = { id, name, price: Number(price) || 0, qty: 1 };
      trackAddToCart(payload);
      ttAddToCart(payload);
      if (redirect) {
        showToast("تمت الإضافة إلى السلة — جاري التوجيه…");
        setTimeout(() => router.push("/cart"), 1800);
        return;
      }
      showToast("تمت الإضافة إلى السلة.");
    } catch {
      showToast(redirect ? "تعذّرت الإضافة، يُرجى المحاولة مجدداً." : "تعذّرت الإضافة.");
    }
    // Reached on failure, or on success without a redirect: allow another add.
    inFlight.current = false;
    setBusy(false);
  }

  return (
    <button type="button" className="product-quick" onClick={onClick} disabled={busy} aria-label={`أضف ${name} للسلة`}>
      {busy ? "..." : "أضف للسلة"}
    </button>
  );
}
