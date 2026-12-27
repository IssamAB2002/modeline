// Shared formatting / validation helpers, matching static-frontend/js/utils.js.

/** "12٬500 DA" — same output as the static site's formatPrice(). */
export function formatPrice(amount) {
  if (amount == null || amount === "") return "";
  return `${Number(amount).toLocaleString("ar-DZ")} DA`;
}

// Algerian mobile numbers: 05/06/07 + 8 digits, optionally prefixed with the
// country code instead of the leading 0: 0781612093 / 213781612093 / +213781612093.
export const ALGERIA_PHONE_RE = /^(?:\+?213|0)[567]\d{8}$/;

export function isValidAlgerianPhone(phone) {
  return ALGERIA_PHONE_RE.test(String(phone || "").replace(/[\s-]/g, ""));
}

/**
 * Error to show under the phone field, or "". While the customer is typing,
 * a number that can still become valid is not flagged; once they leave the
 * field (`left`), an incomplete one is.
 */
export function phoneTypingError(phone, left) {
  const value = String(phone || "").replace(/[\s-]/g, "");
  if (!value || isValidAlgerianPhone(value)) return "";
  const stillPossible = /^(0([567]\d{0,8})?|\+?(2(1(3([567]\d{0,8})?)?)?)?)$/.test(value);
  if (stillPossible && !left) return "";
  return "يُرجى إدخال رقم هاتف جزائري صحيح (مثال: 0781612093).";
}

// Arabic labels for Order.status, copied from Django's Order.Status choices
// (backend/apps/orders/models.py) so the storefront and admin say the same thing.
export const ORDER_STATUS_LABELS = {
  pending: "قيد الانتظار",
  processing: "قيد التأكيد",
  message_sent: "تم ارسال رسالة",
  shipped: "مؤكدة",
  delivered: "لم يتم الرد",
  cancelled: "ملغى",
};

export function orderStatusLabel(status) {
  return ORDER_STATUS_LABELS[status] || status || "";
}
