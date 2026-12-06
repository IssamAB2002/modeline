import { PageHero } from "@/components/page-hero";
import { OrnamentDivider } from "@/components/decor";
import { CartExperience } from "@/components/cart-experience";
import { pageMetadata } from "@/lib/site";

export const metadata = {
  ...pageMetadata({
    title: "سلة التسوق",
    description: "سلة التسوق وإتمام الطلب — Modeline للأزياء التراثية الجزائرية.",
  }),
  robots: { index: false, follow: true },
};

// Markup follows static-frontend/cart.html.
export default function CartPage() {
  return (
    <div className="page-cart">
      <PageHero
        crumb="السلة"
        parents={[{ href: "/shop", label: "المتجر" }]}
        title="سلة"
        emphasis="التسوق"
        subtitle="راجع طلبك وأكمل بيانات التوصيل."
      />
      <OrnamentDivider />
      <CartExperience />
    </div>
  );
}
