const { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } = require("next/constants");

const strip = (value) => value.replace(/\/+$/, "");

/** @type {(phase: string) => import('next').NextConfig} */
module.exports = (phase) => {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;

  // Django's private address. Rewrites are baked into the build, so for
  // `next build` this must be set (Dockerfile.nextjs declares it as a build ARG).
  const djangoOrigin = process.env.DJANGO_API_BASE_URL
    ? strip(process.env.DJANGO_API_BASE_URL)
    : null;
  if (!djangoOrigin && phase === PHASE_PRODUCTION_BUILD) {
    throw new Error(
      "DJANGO_API_BASE_URL must be set when building (the /api rewrite is baked in).",
    );
  }
  const apiTarget = djangoOrigin || "http://127.0.0.1:8000";

  // Public Django origin that serves /admin, /static and /media (Railway:
  // https://api.modeline.store). Django owns those paths; Next.js only
  // redirects old links to it.
  // `next dev` has no public API domain, so it points at the local Django.
  const djangoPublic = strip(
    process.env.DJANGO_PUBLIC_URL || (dev ? apiTarget : "https://api.modeline.store"),
  );

  // Canonical host, and its "www." twin which redirects to it.
  const siteHost = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://modeline.store").host;
  const siteOrigin = `https://${siteHost}`;
  const wwwHost = siteHost.startsWith("www.") ? null : `www.${siteHost}`;

  return {
    output: "standalone",
    // Put the CSS in the HTML instead of render-blocking <link> requests.
    // Trade-off: first paint is faster, but the CSS is no longer cached and Next
    // includes it twice, so the compressed product page grew from about 10 KB to
    // 54 KB. Re-measure if the stylesheets grow; set to false to undo.
    experimental: { inlineCss: true },
    // Django routes end in "/". Next's default trailing-slash redirect would strip it
    // (/api/shop/wilayas/ -> /api/shop/wilayas) before the /api rewrite below.
    skipTrailingSlashRedirect: true,
    // Next.js is the public entry point: the browser calls same-origin /api/* (so the
    // csrftoken cookie works) and this forwards it to Django over the private network.
    async rewrites() {
      return [
        { source: "/api/:path*/", destination: `${apiTarget}/api/:path*/` },
        { source: "/api/:path*", destination: `${apiTarget}/api/:path*` },
      ];
    },
    async redirects() {
      return [
        ...(wwwHost && !dev
          ? [{ source: "/:path*", has: [{ type: "host", value: wwwHost }], destination: `${siteOrigin}/:path*`, permanent: true }]
          : []),
        // Django-owned paths live on the API domain. Old /media and /static links
        // (ads, search results, cached pages) keep working.
        { source: "/admin", destination: `${djangoPublic}/admin/`, permanent: false },
        { source: "/admin/:path*", destination: `${djangoPublic}/admin/:path*`, permanent: false },
        { source: "/media/:path*", destination: `${djangoPublic}/media/:path*`, permanent: false },
        { source: "/static/:path*", destination: `${djangoPublic}/static/:path*`, permanent: false },
        { source: "/index.html", destination: "/", permanent: true },
        { source: "/home.html", destination: "/", permanent: true },
        { source: "/shop.html", destination: "/shop", permanent: true },
        { source: "/cart.html", destination: "/cart", permanent: true },
        { source: "/about.html", destination: "/about", permanent: true },
        { source: "/contact.html", destination: "/contact", permanent: true },
      ];
    },
    async headers() {
      return [
        {
          // public/ files have no content hash in their name, so they cannot be
          // "immutable"; must-revalidate keeps a changed image from sticking.
          source: "/assets/:path*",
          headers: [{ key: "Cache-Control", value: "public, max-age=2592000, must-revalidate" }],
        },
      ];
    },
  };
};
