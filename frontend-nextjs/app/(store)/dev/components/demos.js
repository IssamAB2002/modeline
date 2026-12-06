"use client";

// TEMPORARY — interactive demos for the Phase 2 component review page.
import { useState } from "react";
import { useToast } from "@/components/toast";
import { ThanksOverlay } from "@/components/thanks-overlay";

const SAMPLE_ORDER = { order_number: "ORD-DEMO1234", grand_total_da: "12500" };

export function ComponentDemos() {
  const showToast = useToast();
  const [order, setOrder] = useState(null);
  const [gadget, setGadget] = useState(false);

  return (
    <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap", padding: "0 20px 60px" }}>
      <button type="button" className="btn-primary" onClick={() => showToast("تمت الإضافة إلى السلة — جاري التوجيه…")}>Toast</button>
      <button type="button" className="btn-primary" onClick={() => { setGadget(false); setOrder({ ...SAMPLE_ORDER }); }}>ThanksOverlay (store)</button>
      <button type="button" className="btn-primary" onClick={() => { setGadget(true); setOrder({ ...SAMPLE_ORDER }); }}>ThanksOverlay (gadget)</button>
      {gadget
        ? <ThanksOverlay order={order} reload duration={4000} buttonLabel="إغلاق" redirectNote="سيتم تحديث الصفحة تلقائياً خلال لحظات…" />
        : <ThanksOverlay order={order} />}
    </div>
  );
}
