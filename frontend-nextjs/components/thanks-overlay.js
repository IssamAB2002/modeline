"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { djangoJson } from "@/lib/browser-api";
import { formatPrice } from "@/lib/format";

const DEFAULT_MESSAGE = "سيتواصل معك فريقنا قريباً لتأكيد طلبك وتحديد موعد التوصيل.";

/**
 * Admin-editable thanks text (`/orders/thanks-message/`). Call it when the
 * checkout form mounts so the text is ready before the order completes,
 * as the static pages did.
 */
export function useThanksMessage() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    djangoJson("/orders/thanks-message/").then((data) => { if (active) setMessage(data?.body || ""); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return message;
}

/**
 * Order-confirmation popup with countdown bar, then redirect.
 * Store (cart page, classic product): 6 s → /shop.
 * Gadget product: pass `reload`, buttonLabel="إغلاق", duration={4000}; the
 * page reloads itself instead of linking into the store.
 */
export function ThanksOverlay({
  order,
  message,
  duration = 6000,
  href = "/shop",
  reload = false,
  buttonLabel = "العودة للمتجر الآن",
  redirectNote = "سيتم تحويلك تلقائياً إلى المتجر خلال لحظات…",
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const buttonRef = useRef(null);

  const leave = () => {
    if (reload) window.location.reload();
    else router.push(href);
  };

  useEffect(() => {
    if (!order) return undefined;
    buttonRef.current?.focus();
    // Two frames so the bar paints at full width before the transition starts.
    let frame2;
    const frame1 = requestAnimationFrame(() => { frame2 = requestAnimationFrame(() => setRunning(true)); });
    const timer = setTimeout(leave, duration);
    return () => { cancelAnimationFrame(frame1); cancelAnimationFrame(frame2); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  if (!order) return null;

  return (
    <div className="thanks-overlay" role="dialog" aria-modal="true" aria-labelledby="thanks-title">
      <div className="thanks-popup">
        <div className="thanks-icon" aria-hidden="true">✓</div>
        <div className="thanks-eyebrow">تم استلام طلبك</div>
        <h2 className="thanks-title" id="thanks-title">شكراً لثقتك بنا</h2>
        <div className="thanks-order-num">رقم الطلب: {order.order_number || ""}</div>
        <p className="thanks-msg">{message || DEFAULT_MESSAGE}</p>
        <div className="thanks-total">{order.grand_total_da ? `الإجمالي: ${formatPrice(order.grand_total_da)}` : ""}</div>
        <div className="thanks-countdown-wrap">
          <div
            className="thanks-countdown-bar"
            style={{ transition: `transform ${duration}ms linear`, transform: running ? "scaleX(0)" : undefined }}
          />
        </div>
        <p className="thanks-redirect-note">{redirectNote}</p>
        <a
          ref={buttonRef}
          href={reload ? undefined : href}
          role={reload ? "button" : undefined}
          tabIndex={0}
          className="thanks-shop-btn"
          onClick={(event) => { event.preventDefault(); leave(); }}
          onKeyDown={(event) => { if (reload && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); leave(); } }}
        >
          {buttonLabel}
        </a>
      </div>
    </div>
  );
}
