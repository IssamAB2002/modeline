import { djangoGet } from "@/lib/server-api";
import { getPageResults } from "@/lib/api-contracts";

export async function publicData(path, fallback = []) {
  try {
    return await djangoGet(path);
  } catch {
    return fallback;
  }
}

export async function productsPage(query = "") {
  const payload = await publicData(`/shop/products/${query ? `?${query}` : ""}`, null);
  if (!payload) return { items: [], count: 0, failed: true, next: null, previous: null };
  return { items: getPageResults(payload), count: payload.count ?? getPageResults(payload).length, next: payload.next, previous: payload.previous, failed: false };
}

export function imageUrl(url) {
  if (!url) return null;
  try { return new URL(url, process.env.NEXT_PUBLIC_SITE_URL || "https://modeline.store").toString(); }
  catch { return null; }
}
