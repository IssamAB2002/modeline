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
