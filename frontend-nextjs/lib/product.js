// Product-page helpers shared by the server page and the client components.
// Ported from static-frontend/js/product.js.

export const BADGE_AR = { sale: "تخفيض", new: "جديد", limited: "كمية محدودة", bestseller: "الأكثر مبيعاً" };

export const AVAILABILITY = {
  in_stock: { dot: "", label: "متوفر" },
  low_stock: { dot: "low", label: "كميات محدودة" },
  out_of_stock: { dot: "out", label: "غير متوفر" },
  pre_order: { dot: "low", label: "طلب مسبق" },
  discontinued: { dot: "out", label: "غير متوفر" },
};

// Matches .product-layout: one column (16px side padding) up to 820px, then two.
export const GALLERY_SIZES = "(min-width: 821px) 512px, calc(100vw - 32px)";

/** Badge key ("sale", …) or null. */
export function productBadge(product) {
  const raw = product?.badge && product.badge !== "none" ? String(product.badge) : "";
  return raw || null;
}

/**
 * Price of one complete choice. Same rule as backend/apps/shop/pricing.py:
 * size + colour beats size, size beats colour, otherwise the product's price.
 */
function variantPrice(product, size, color) {
  let best = { price: product.price, oldPrice: product.old_price };
  let bestScore = 0;
  for (const row of product.variant_prices || []) {
    if ((row.size && row.size !== size) || (row.color && row.color !== color)) continue;
    const score = (row.size ? 2 : 0) + (row.color ? 1 : 0);
    if (score > bestScore) {
      best = { price: row.price, oldPrice: row.old_price };
      bestScore = score;
    }
  }
  return { price: parseFloat(best.price) || 0, oldPrice: best.oldPrice ? parseFloat(best.oldPrice) : null };
}

/**
 * Price to show for a possibly incomplete choice ("" = not picked yet).
 * While the missing pick could still change the price, returns the cheapest
 * possible one with isFrom: true ("ابتداءً من").
 */
export function priceFor(product, size, color) {
  const sizes = size ? [size] : (product.sizes || []).map((s) => s.name);
  const colors = color ? [color] : (product.colors || []).map((c) => c.name_ar);
  const options = (sizes.length ? sizes : [""]).flatMap((s) =>
    (colors.length ? colors : [""]).map((c) => variantPrice(product, s, c)),
  );
  const cheapest = options.reduce((a, b) => (b.price < a.price ? b : a));
  return { ...cheapest, isFrom: options.some((option) => option.price !== cheapest.price) };
}

/** Smallest-width URL of a srcset, for the small thumbnails. */
export function smallestSrcsetUrl(srcset) {
  const first = srcset?.split(",")[0]?.trim();
  return first ? first.split(" ")[0] : null;
}

/**
 * Gallery slides, in static's order: the video first, then the main image,
 * then the extra images (skipping a duplicate of the main image).
 */
export function buildSlides(product) {
  const slides = [];
  if (product.video_url) {
    slides.push({ type: "video", url: product.video_url, poster: product.video_thumbnail_url || "", alt: product.name_ar || "" });
  }
  if (product.image_url) {
    slides.push({
      type: "image",
      url: product.image_webp_url || product.image_url,
      webpSrcset: product.image_webp_srcset || "",
      fallbackSrcset: product.image_fallback_srcset || "",
      alt: product.name_ar || "",
      colorId: null,
    });
  }
  for (const image of product.images || []) {
    if (!image.url || image.url === product.image_url) continue;
    slides.push({
      type: "image",
      url: image.webp_url || image.url,
      webpSrcset: image.webp_srcset || "",
      fallbackSrcset: image.fallback_srcset || "",
      alt: image.alt_text || product.name_ar || "",
      colorId: image.color ?? null,
    });
  }
  return slides;
}
