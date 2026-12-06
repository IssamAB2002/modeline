import { Topbar } from "@/components/topbar";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

// Store chrome, same structure as the static pages:
//   .page-shell > topbar → nav → page content → footer
// Used by app/(store)/layout.js, the classic product page and the root
// not-found page. Never used by gadget product pages, which must not link
// into the store. The product page passes topbar={false} (static hid it there).
export function SiteChrome({ children, topbar = true }) {
  return (
    <div className="page-shell">
      {topbar && <Topbar />}
      <SiteNav />
      {children}
      <SiteFooter />
    </div>
  );
}
