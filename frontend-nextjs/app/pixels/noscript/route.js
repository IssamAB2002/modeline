import { pixelIds } from "@/lib/pixel-config";

// GET /pixels/noscript: the <noscript> PageView image for visitors without
// JavaScript. Pages are prerendered, so the image can't carry the runtime
// pixel ID itself; it points here and is redirected to Meta's tracking image.
export const dynamic = "force-dynamic";

export function GET() {
  const { meta } = pixelIds();
  if (!meta) return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  const url = `https://www.facebook.com/tr?id=${encodeURIComponent(meta)}&ev=PageView&noscript=1`;
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
}
