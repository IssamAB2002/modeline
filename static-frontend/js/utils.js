// Shared utility functions used across 2+ page modules.

export function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// Formats a number as Algerian price string: "12,500 DA"
export function formatPrice(amount) {
  if (amount == null) return '';
  return Number(amount).toLocaleString('ar-DZ') + ' DA';
}

// Returns a 5-star string: "★★★★☆"
export function renderStars(rating) {
  const r = Math.min(5, Math.max(0, Math.round(parseFloat(rating) || 0)));
  return '★'.repeat(r) + '☆'.repeat(5 - r);
}

// Algerian mobile numbers: 05/06/07 + 8 digits, optionally prefixed with
// the country code instead of the leading 0 (213 or +213). Covers all 3
// forms customers type: 0781612093 / 213781612093 / +213781612093.
const ALGERIA_PHONE_RE = /^(?:\+?213|0)[567]\d{8}$/;

export function isValidAlgerianPhone(phone) {
  const cleaned = String(phone || '').replace(/[\s-]/g, '');
  return ALGERIA_PHONE_RE.test(cleaned);
}

// Shows the global .toast element with a message, auto-hides after `ms`.
export function showToast(msg, ms = 3000) {
  let el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), ms);
}
