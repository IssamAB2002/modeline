import { pixelIds } from "@/lib/pixel-config";

// GET /pixels/script: the Meta + TikTok loader, with the pixel IDs read from
// the environment at request time (see lib/pixel-config.js). Loaded by
// components/pixels.js. The base snippets are the vendors' standard ones,
// copied from the static pages. After init + first PageView it sets
// window.__pixelsReady and fires "pixels:ready", which flushes events that
// lib/pixel.js / lib/tiktok.js queued before the pixels existed.
export const dynamic = "force-dynamic";

function metaSnippet(id) {
  return `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
window.__metaPixelId=${JSON.stringify(id)};
fbq('init',window.__metaPixelId,window.__metaMatch||{});
fbq('track','PageView');`;
}

function tiktokSnippet(id) {
  return `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=d.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=d.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};
ttq.load(${JSON.stringify(id)});
ttq.page();
}(window,document,'ttq');`;
}

export function GET() {
  const { meta, tiktok } = pixelIds();
  const body = `(function(){
if (window.__pixelsLoaded) return;
window.__pixelsLoaded = true;
${meta ? metaSnippet(meta) : "/* Meta pixel off */"}
${tiktok ? tiktokSnippet(tiktok) : "/* TikTok pixel off */"}
window.__pixelsReady = true;
window.dispatchEvent(new Event("pixels:ready"));
})();
`;
  return new Response(body, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      // Short cache: a changed ID reaches browsers within 5 minutes of a restart.
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
