import { IBM_Plex_Sans_Arabic } from "next/font/google";

// Self-hosted by next/font: no render-blocking Google Fonts request and a
// size-adjusted fallback, so text doesn't shift when the font arrives.
// Exposed as --font-plex, which the ported CSS (app/styles) uses everywhere.
//
// Keep this list short: every weight × preloaded subset is one file fetched at
// high priority, competing with the product photo. `subsets` only controls
// preloading; Latin glyphs (digits in prices) still load when a page uses them.
// CSS asking for 300 or 500 falls back to 400.
export const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "600", "700"],
  display: "swap",
  variable: "--font-plex",
});
