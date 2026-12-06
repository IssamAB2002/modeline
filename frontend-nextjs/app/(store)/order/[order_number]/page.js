import { djangoGet } from "@/lib/server-api";
import { PageHero } from "@/components/page-hero";
import { OrnamentDivider } from "@/components/decor";
import { OrderDetails } from "@/components/order-details";
import { OrderLookup } from "@/components/order-lookup";
import { pageMetadata } from "@/lib/site";

// Order pages hold customer details: keep them out of search indexes.
export const metadata = { ...pageMetadata({ title: "تفاصيل الطلب" }), robots: { index: false, follow: false } };

export default async function OrderPage({ params }) {
  const { order_number } = await params;
  let order = null;
  try {
    order = await djangoGet(`/orders/${encodeURIComponent(order_number)}/`, { revalidate: 0 });
  } catch {
    // Not written yet (async Celery task) or Django unavailable: poll from the browser.
  }

  return (
    <div className="page-cart">
      <PageHero
        crumb="تفاصيل الطلب"
        parents={[{ href: "/shop", label: "المتجر" }]}
        title="تفاصيل"
        emphasis="الطلب"
        subtitle={`رقم الطلب: ${order_number}`}
      />
      <OrnamentDivider />
      {order ? <OrderDetails order={order} /> : <OrderLookup orderNumber={order_number} />}
    </div>
  );
}
