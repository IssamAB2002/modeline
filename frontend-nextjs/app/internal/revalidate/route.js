import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

// On-demand cache refresh, called by Django (apps/shop/tasks.py) after an admin
// save commits, so product pages show the change on the next visit instead of
// up to PRODUCT_REVALIDATE seconds later. Django calls this over the internal
// network; Caddy answers 404 for /internal/* from the public internet, and the
// shared REVALIDATE_SECRET is required either way.

// Only tags this app actually puts on its fetches (lib/server-api.js).
const ALLOWED_TAG = /^(products|product-\d+|home-settings|contact-info)$/;
const MAX_TAGS = 50;

function sha256(value) {
  return createHash("sha256").update(value).digest();
}

// Hashing first gives equal-length buffers, so the comparison is constant-time
// whatever length the caller sends.
function secretMatches(provided, expected) {
  return timingSafeEqual(sha256(provided), sha256(expected));
}

export async function POST(request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) {
    return Response.json({ error: "revalidation not configured" }, { status: 503 });
  }

  const auth = request.headers.get("authorization") || "";
  const provided = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!provided || !secretMatches(provided, secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }

  const requested = Array.isArray(body?.tags) ? body.tags : [];
  const tags = [...new Set(requested.filter((tag) => typeof tag === "string" && ALLOWED_TAG.test(tag)))];
  if (!tags.length || tags.length > MAX_TAGS) {
    return Response.json({ error: "no valid tags" }, { status: 400 });
  }

  // expire: 0 drops the cached entry now, so the next visitor gets a fresh
  // render rather than one last stale copy (what the "max" profile would do).
  for (const tag of tags) revalidateTag(tag, { expire: 0 });

  return Response.json({ revalidated: tags });
}
