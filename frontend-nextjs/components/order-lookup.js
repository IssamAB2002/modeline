"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { djangoJson } from "@/lib/browser-api";
import { OrderDetails } from "@/components/order-details";

const MAX_ATTEMPTS = 10;
const RETRY_MS = 1500;

/**
 * Shown when the server couldn't load the order. Orders are written by a
 * Celery task after checkout, so a fresh order can 404 for a few seconds:
 * poll, then offer a retry.
 */
export function OrderLookup({ orderNumber }) {
  const [order, setOrder] = useState(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer;
    async function lookup(attempt) {
      try {
        const result = await djangoJson(`/orders/${encodeURIComponent(orderNumber)}/`);
        if (!cancelled) setOrder(result);
      } catch {
        if (cancelled) return;
        if (attempt < MAX_ATTEMPTS) timer = setTimeout(() => lookup(attempt + 1), RETRY_MS);
        else setGaveUp(true);
      }
    }
    lookup(1);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [orderNumber, round]);

  if (order) return <OrderDetails order={order} />;

  return (
    <div className="cart-empty" role="status">
      <div className="cart-empty-icon" aria-hidden="true">◇</div>
      <h2 className="cart-empty-title">طلب رقم {orderNumber}</h2>
      {gaveUp ? (
        <>
          <p className="cart-empty-sub">تعذّر تحميل تفاصيل الطلب حالياً.</p>
          <button type="button" className="btn-primary" onClick={() => { setGaveUp(false); setRound((n) => n + 1); }}>
            إعادة المحاولة
          </button>
        </>
      ) : (
        <>
          <p className="cart-empty-sub">جارٍ تأكيد تفاصيل الطلب…</p>
          <div className="spinner" />
        </>
      )}
      <p style={{ marginTop: 24 }}>
        <Link href="/shop" className="cart-continue-btn">← متابعة التسوق</Link>
      </p>
    </div>
  );
}
