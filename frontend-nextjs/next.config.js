const { PHASE_DEVELOPMENT_SERVER } = require("next/constants");

/** @type {(phase: string) => import('next').NextConfig} */
module.exports = (phase) => {
  // In production Caddy sends /api/* to Django before Next.js sees it. `next dev`
  // has no Caddy in front, so browser calls to /api/* would 404 on :3000. Proxy
  // them to Django in dev only.
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  const djangoOrigin = (process.env.DJANGO_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

  return {
    output: "standalone",
    // Django routes end in "/". Next's default trailing-slash redirect would strip it
    // (/api/shop/wilayas/ -> /api/shop/wilayas) before the rewrite. Dev only, so
    // production page URLs keep their normal redirect.
    ...(dev ? { skipTrailingSlashRedirect: true } : {}),
    async rewrites() {
      if (!dev) return [];
      return [
        { source: "/api/:path*/", destination: `${djangoOrigin}/api/:path*/` },
        { source: "/api/:path*", destination: `${djangoOrigin}/api/:path*` },
      ];
    },
    async redirects() {
      return [
        { source: "/index.html", destination: "/", permanent: true },
        { source: "/home.html", destination: "/", permanent: true },
        { source: "/shop.html", destination: "/shop", permanent: true },
        { source: "/cart.html", destination: "/cart", permanent: true },
        { source: "/about.html", destination: "/about", permanent: true },
        { source: "/contact.html", destination: "/contact", permanent: true },
      ];
    },
  };
};
