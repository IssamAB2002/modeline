import { productsPage } from "@/lib/public-data";
import { PageHero } from "@/components/page-hero";
import { ShopBrowser } from "@/components/shop-browser";
import { PAGE_SIZE, normalizeSort } from "@/lib/shop";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "المتجر",
  description: "تشكيلة الأزياء التراثية الجزائرية — قفطان، برنوس، حايك — مصنوع بيدوياً.",
  ogDescription: "تشكيلة الأزياء التراثية الجزائرية — قفطان، برنوس، حايك — مصنوع بيدوياً في الجزائر.",
});

// Markup follows static-frontend/shop.html. Django returns one page; the
// client filters and sorts it (see components/shop-browser.js).
export default async function ShopPage({ searchParams }) {
  const params = await searchParams;
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const data = await productsPage(new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) }).toString());

  return (
    <div className="page-shop">
      <PageHero
        crumb="المتجر"
        title="تشكيلة"
        emphasis="Modeline"
        subtitle="أزياء تراثية جزائرية أصيلة، مختارة بعناية من حرفيين موثوقين."
      />
      <ShopBrowser
        products={data.items}
        count={data.count}
        page={page}
        initialSort={normalizeSort(params.sort)}
        failed={data.failed}
      />
    </div>
  );
}
