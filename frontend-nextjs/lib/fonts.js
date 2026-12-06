import { IBM_Plex_Sans_Arabic } from "next/font/google";

// Self-hosted by next/font: no render-blocking Google Fonts request and a
// size-adjusted fallback, so text doesn't shift when the font arrives.
// Exposed as --font-plex, which the ported CSS (app/styles) uses everywhere.
export const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
  variable: "--font-plex",
});
