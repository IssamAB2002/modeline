import { SiteChrome } from "@/components/site-chrome";

// Route group: wraps Home, Shop, About, Contact, Cart and Order pages in the
// store chrome without changing their URLs.
export default function StoreLayout({ children }) {
  return <SiteChrome>{children}</SiteChrome>;
}
