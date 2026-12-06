import { Lateef } from "next/font/google";

// Lateef is used only by gadget product pages (app/styles/product-gadget.css).
// It's imported only by the product route, and the browser downloads it only
// when an element inside .gadget-theme uses it. preload is off because the
// same route also serves classic products, which never use this font.
export const lateef = Lateef({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
  preload: false,
  variable: "--font-lateef",
});
