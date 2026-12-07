import { preconnect } from "react-dom";
import { CartSync } from "@/components/cart-sync";
import { Pixels } from "@/components/pixels";
import { ToastProvider } from "@/components/toast";
import { plexArabic } from "@/lib/fonts";
import { pageMetadata } from "@/lib/site";
import "./globals.css";

// Store chrome (topbar, nav, footer) is NOT rendered here: it lives in
// app/(store)/layout.js and the classic product page, so gadget product
// pages ship with no store links in their HTML.
export const metadata = {
  ...pageMetadata({
    description: "ملابس تقليدية راقية وملابس أطفال وإكسسوارات — أجمل ما في التراث الجزائري، يصل إلى بابك.",
  }),
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://modeline.store"),
};

// Product images and videos are served by Django on its own domain.
const mediaOrigin = process.env.DJANGO_PUBLIC_URL || "https://api.modeline.store";

export default function RootLayout({ children }) {
  // Open that connection while the HTML is still loading, not when the first
  // <img> is found.
  preconnect(mediaOrigin);

  return (
    // data-scroll-behavior: main.css sets `scroll-behavior: smooth` on <html>; this
    // lets Next turn it off during route changes so navigation doesn't animate.
    // suppressHydrationWarning: browser extensions (e.g. "webcrx") add attributes
    // to <html> before React loads. Applies to this element's attributes only.
    <html lang="ar" dir="rtl" className={plexArabic.variable} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <ToastProvider>
          {children}
          <CartSync />
        </ToastProvider>
        <Pixels />
      </body>
    </html>
  );
}
