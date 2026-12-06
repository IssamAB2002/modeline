"use client";

import { useState } from "react";
import { formatPrice } from "@/lib/format";
// Same price rule as the quick-order form, so the tab never quotes a
// different fee than the order is charged.
import { shippingPrice } from "@/lib/checkout";

// Description / details / shipping tabs, ported from static product.js.
// The static reviews tab is removed (plan §1b). The wilaya list comes from the
// quick-order form's useDeliveryAreas, so the shipping tab makes no request.
export function ProductTabs({ product, wilayas, shippingText }) {
  const details = (product.details || "").split("\n").map((line) => line.trim()).filter(Boolean);
  const tabs = [
    { key: "description", label: "الوصف" },
    ...(details.length ? [{ key: "details", label: "التفاصيل" }] : []),
    { key: "shipping", label: "الشحن" },
  ];
  const [active, setActive] = useState("description");
  const [wilayaId, setWilayaId] = useState("");
  const wilaya = wilayas.find((w) => String(w.id) === wilayaId);

  return (
    <div className="pi-tabs">
      <div className="pi-tab-nav" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`tab-btn-${tab.key}`}
            aria-selected={active === tab.key}
            aria-controls={`tab-${tab.key}`}
            className={`tab-btn${active === tab.key ? " active" : ""}`}
            onClick={() => setActive(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="pi-tab-content">
        <div className={`tab-panel${active === "description" ? " active" : ""}`} id="tab-description" role="tabpanel" aria-labelledby="tab-btn-description">
          {/* Plain text with line breaks kept. Static injected this field as raw HTML. */}
          <div className="tab-description" style={{ whiteSpace: "pre-line" }}>
            {product.description_ar || product.short_description_ar || ""}
          </div>
        </div>

        {details.length > 0 && (
          <div className={`tab-panel${active === "details" ? " active" : ""}`} id="tab-details" role="tabpanel" aria-labelledby="tab-btn-details">
            <ul className="tab-details-list">
              {details.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          </div>
        )}

        <div className={`tab-panel${active === "shipping" ? " active" : ""}`} id="tab-shipping" role="tabpanel" aria-labelledby="tab-btn-shipping">
          <p className="tab-shipping-intro">{shippingText.intro}</p>
          <div className="shipping-wilaya-wrap">
            <select
              className="shipping-wilaya-select"
              aria-label="الولاية"
              value={wilayaId}
              onChange={(event) => setWilayaId(event.target.value)}
            >
              <option value="">— اختر الولاية لعرض سعر الشحن —</option>
              {wilayas.map((w) => <option key={w.id} value={w.id}>({w.code}) {w.name_ar}</option>)}
            </select>
            {wilaya && (
              <div className="shipping-price-display" aria-live="polite">
                <div className="shipping-price-row">
                  <span className="shipping-price-label">🏠 توصيل للبيت</span>
                  <span className="shipping-price-val">{formatPrice(shippingPrice(wilaya, "home"))}</span>
                </div>
                <div className="shipping-price-row">
                  <span className="shipping-price-label">📦 مكتب التوصيل</span>
                  <span className="shipping-price-val">{formatPrice(shippingPrice(wilaya, "desk"))}</span>
                </div>
              </div>
            )}
          </div>
          <div className="shipping-info-lines">
            {shippingText.algeria && <div className="shipping-info-line">🇩🇿 {shippingText.algeria}</div>}
            {shippingText.tracking && <div className="shipping-info-line">📍 {shippingText.tracking}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
