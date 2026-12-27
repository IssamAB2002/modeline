import "server-only";
import { cache } from "react";

const API_SUFFIX = "/api";

function apiUrl(path) {
  const origin = process.env.DJANGO_API_BASE_URL || "http://127.0.0.1:8000";
  const base = origin.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${API_SUFFIX}${normalizedPath}`;
}

/** Fetch public Django data from a Server Component or other server-only code. */
export async function djangoGet(path, { revalidate = 300, tags = [] } = {}) {
  const response = await fetch(apiUrl(path), {
    headers: { Accept: "application/json" },
    ...(revalidate === 0
      ? { cache: "no-store" }
      : { next: { revalidate, ...(tags.length ? { tags } : {}) } }),
  });

  if (!response.ok) {
    throw new DjangoApiError(`Django API returned ${response.status} for ${path}`, {
      status: response.status,
      path,
    });
  }
  return response.json();
}

export class DjangoApiError extends Error {
  constructor(message, { status, path } = {}) {
    super(message);
    this.name = "DjangoApiError";
    this.status = status;
    this.path = path;
  }
}

// Product data is public and the same for every visitor, so Next.js keeps it
// for PRODUCT_REVALIDATE seconds. A burst of ad clicks then costs one Django
// call per product per minute instead of one per visitor. Price/stock shown can
// lag an admin edit by up to that long; when it expires, the stale copy is
// served while a fresh one is fetched in the background. Tags allow on-demand
// revalidateTag("products") / revalidateTag(`product-${id}`) later.
// React cache() still dedupes generateMetadata + page into one call per render.
export const PRODUCT_REVALIDATE = 60;
export const getProduct = cache((id) =>
  djangoGet(`/shop/products/${id}/`, {
    revalidate: PRODUCT_REVALIDATE,
    tags: ["products", `product-${id}`],
  }),
);
export const getProducts = (query = "") =>
  djangoGet(`/shop/products/${query ? `?${query}` : ""}`, {
    revalidate: PRODUCT_REVALIDATE,
    tags: ["products"],
  });
// Lowest home/desk delivery price, worked out by Django's worker. The default
// (same as MIN_DELIVERY_DA) keeps the page up if the endpoint fails.
export const getDeliveryMinimums = () =>
  djangoGet("/shop/delivery-minimums/", { revalidate: PRODUCT_REVALIDATE })
    .catch(() => ({ home: 350, desk: 350 }));
export const getHomeSettings = () =>
  djangoGet("/home/front-settings/", { tags: ["home-settings"] });
export const getTrustStrips = () => djangoGet("/home/trust-strips/", { tags: ["home-settings"] });
export const getContactInfo = () => djangoGet("/home/contact-info/", { tags: ["contact-info"] });
