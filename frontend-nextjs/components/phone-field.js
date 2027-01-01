"use client";

import { useState } from "react";
import { isValidAlgerianPhone, phoneTypingError } from "@/lib/format";

/** Checkout phone input (cart page and quick order) that validates as you type. */
export function PhoneField({ id, value, onChange }) {
  const [left, setLeft] = useState(false);
  const error = phoneTypingError(value, left);
  const errorId = `${id}-error`;
  return (
    <div className="form-group full">
      <label className="form-label" htmlFor={id}>رقم الهاتف *</label>
      <input
        id={id}
        className="cart-input"
        type="tel"
        inputMode="tel"
        placeholder="0555 123 456"
        autoComplete="tel"
        value={value}
        onChange={onChange}
        onFocus={() => setLeft(false)}
        onBlur={() => setLeft(true)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      />
      {error && <div className="field-error" id={errorId} role="alert">{error}</div>}
      {/* The number is saved before the order is sent (lib/draft-order.js). */}
      <div className="field-note">
        {/* bdi: a "+213 …" number must not be reordered by the Arabic text. */}
        {isValidAlgerianPhone(value)
          ? <>سوف نتصل بك على <bdi dir="ltr">{value.trim()}</bdi></>
          : "سوف نتصل بك لتأكيد طلبك"}
      </div>
    </div>
  );
}
