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
