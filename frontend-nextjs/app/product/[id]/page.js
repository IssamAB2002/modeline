import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDeliveryMinimums, getProduct, getProducts } from "@/lib/server-api";
import { getSettings } from "@/lib/settings";
import { getPageResults } from "@/lib/api-contracts";
import { ProductExperience } from "@/components/product-experience";
import { ProductCard } from "@/components/product-card";
import { SiteChrome } from "@/components/site-chrome";
import { OrnamentDivider, SectionHeader } from "@/components/decor";
import { lateef } from "@/lib/gadget-font";

const origin = process.env.NEXT_PUBLIC_SITE_URL || "https://modeline.store";

// Incremental static regeneration: each product page is rendered on its first
// visit, then served from cache and rebuilt in the background at most once a
// minute. The empty list means nothing is prebuilt, so `next build` never needs
// Django to be reachable. Must be a literal (Next reads it statically); keep in
// sync with PRODUCT_REVALIDATE in lib/server-api.js.
export const revalidate = 60;
export async function generateStaticParams() {
  return [];
}

// Only a Django 404 means the product does not exist. Any other failure
// (backend down, timeout, 5xx) is rethrown so app/error.js shows a retry
// instead of telling ad traffic and crawlers the product is gone.
async function loadProduct(id) {
  try {
    return await getProduct(id);
  } catch (error) {
    if (error?.status === 404) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }) {
  const { id } = await params;
  let product;
  try { product = await getProduct(id); } catch (error) {
    return { title: { absolute: error?.status === 404 ? "المنتج غير موجود — Modeline" : "Modeline" } };
  }
  // The square share image has a known size; the fallback is the raw photo,
  // whose size we don't know, so none is declared for it.
  const image = product.share_image_url || product.image_url || product.images?.[0]?.url;
  const imageSize = product.share_image_url ? { width: 1080, height: 1080 } : {};
  const url = `${origin}/product/${product.id}`;
  const availability = ["in_stock", "low_stock"].includes(product.availability) ? "in stock" : "out of stock";
  return {
    title: { absolute: `${product.name_ar} — Modeline` },
    description: product.short_description_ar || product.name_ar,
    alternates: { canonical: url },
    openGraph: { type: "website", locale: "ar_DZ", siteName: "Modeline", title: product.name_ar,
      description: product.short_description_ar || product.name_ar, url, images: image ? [{ url: image, alt: product.name_ar, ...imageSize }] : [],
      videos: product.video_url ? [{ url: product.video_url, type: "video/mp4" }] : [] },
    twitter: { card: "summary_large_image", title: product.name_ar,
      description: product.short_description_ar || product.name_ar, images: image ? [image] : [] },
    other: { "product:price:amount": String(product.price), "product:price:currency": "DZD", "product:availability": availability },
  };
}

/**
 * Up to 4 related products, as static _loadRelated: same category first, then
 * new arrivals. Gadget pages stay within their own category, so they never
 * link into the classic store. Failures just hide the section.
 */
async function RelatedProducts({ product, gadget }) {
  const slug = product.category?.slug;
  const queries = [];
  if (slug) queries.push(`category=${encodeURIComponent(slug)}&page_size=4`);
  if (!gadget) queries.push("is_new=true&page_size=4");
  const pages = await Promise.all(queries.map((q) => getProducts(q).catch(() => null)));

  const seen = new Set([product.id]);
  const related = [];
  for (const item of pages.flatMap((page) => getPageResults(page))) {
    if (related.length >= 4) break;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    related.push(item);
  }
  if (!related.length) return null;

  return (
    <section className="related-section" aria-label="قطع مشابهة">
      <OrnamentDivider />
      <SectionHeader eyebrow="قد يعجبك أيضاً">قطع <em>مشابهة</em></SectionHeader>
      <div className="related-grid">
        {related.map((item) => <ProductCard key={item.id} product={item} quickAddRedirect={false} />)}
      </div>
    </section>
  );
}

function ProductHero({ product, className = "" }) {
  return (
    <div className={`page-hero pdp-hero${className ? ` ${className}` : ""}`}>
      <h1 className="page-title pdp-hero-title">{product.name_ar}</h1>
      {product.origin && <p className="page-subtitle">{product.origin}</p>}
    </div>
  );
}

export default async function ProductPage({ params }) {
  const { id } = await params;
  const [product, settings, minDelivery] = await Promise.all([loadProduct(id), getSettings(), getDeliveryMinimums()]);
  const gadget = Boolean(product.category?.is_gadget);
  const shippingText = {
    intro: settings.product_shipping_intro,
    algeria: settings.product_shipping_algeria,
    tracking: settings.product_shipping_tracking,
  };
  const related = (
    <Suspense fallback={null}>
      <RelatedProducts product={product} gadget={gadget} />
    </Suspense>
  );

  // Gadget products are standalone landing pages: no store chrome in the HTML,
  // blue palette + Lateef from product-gadget.css via the .gadget-theme wrapper.
  if (gadget) {
    return (
      <div className={`gadget-theme ${lateef.variable}`}>
        <div className="page-shell gadget-page-shell">
          <header className="gadget-header">
            <span className="gadget-header-logo">{settings.gadget_header_title_ar || "Modeline"}</span>
          </header>
          <main>
            <ProductHero product={product} className="gadget-hero" />
            <ProductExperience product={product} gadget shippingText={shippingText} minDelivery={minDelivery} />
            {related}
          </main>
          <footer className="gadget-footer">
            <span>© {new Date().getFullYear()} Modeline</span>
          </footer>
        </div>
      </div>
    );
  }

  // .page-product scopes product.css's overrides of the shared chrome
  // (hidden topbar, shorter mobile nav, footer space for the sticky bar).
  return (
    <div className="page-product">
      <SiteChrome topbar={false}>
        <main>
          <ProductHero product={product} />
          <ProductExperience product={product} shippingText={shippingText} minDelivery={minDelivery} />
          {related}
        </main>
      </SiteChrome>
    </div>
  );
}
