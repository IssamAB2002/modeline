// Shop constants shared by the server page and the client ShopBrowser.

export const PAGE_SIZE = 24;
export const PRICE_MAX = 50000;

// Static labels and order, without "الأعلى تقييماً" (ratings removed, plan §1b).
export const SORT_OPTIONS = [
  ["featured", "المميزة أولاً"],
  ["bestseller", "الأكثر مبيعاً"],
  ["new", "الأحدث"],
  ["price_asc", "السعر: من الأقل"],
  ["price_desc", "السعر: من الأعلى"],
];

const SORT_KEYS = new Set(SORT_OPTIONS.map(([key]) => key));

/** Unknown or removed values (e.g. ?sort=rating) fall back to the default. */
export const normalizeSort = (value) => (SORT_KEYS.has(value) ? value : "featured");
