// TEMPORARY Phase 2 component review page — delete after Phase 7.
// Not linked anywhere, noindex, and returns 404 in production builds.
import { notFound } from "next/navigation";
import { productsPage, publicData } from "@/lib/public-data";
import { PageHero } from "@/components/page-hero";
import { GoldRule, IntroStatement, OrnamentDivider, SectionHeader, Spinner } from "@/components/decor";
import { ProductGrid } from "@/components/product-grid";
import { ReviewCard, TestimonialCard } from "@/components/review-card";
import { ComponentDemos } from "./demos";

export const metadata = { title: { absolute: "Components — dev" }, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ComponentsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const [products, reviews] = await Promise.all([
    productsPage("page_size=8"),
    publicData("/about/reviews/?limit=3", []),
  ]);
  const sample = Array.isArray(reviews) && reviews.length
    ? reviews
    : [{ id: 0, body_ar: "قطعة رائعة وخدمة ممتازة.", client_name_ar: "سارة", location_ar: "الجزائر", created_at: "2026-10-01" }];

  return (
    <>
      <PageHero crumb="المكونات" title="مراجعة" emphasis="المكونات" subtitle="صفحة مؤقتة لمقارنة المكونات المشتركة مع الموقع الثابت." />

      <IntroStatement eyebrow="IntroStatement" title={<>قرون من التقاليد، <span>متاحة اليوم</span></>} text="كل قطعة في مجموعتنا مصدرها مباشرة من عائلات الحرفيين الجزائريين." />
      <GoldRule>✦ GoldRule ✦</GoldRule>

      <OrnamentDivider />
      <SectionHeader eyebrow="ProductGrid">قطع <span>مختارة</span> هذا الموسم</SectionHeader>
      <section className="products-section">
        <ProductGrid products={products.items} />
      </section>

      <OrnamentDivider />
      <SectionHeader eyebrow="TestimonialCard">كلمات من <span>عملائنا</span></SectionHeader>
      <section className="testimonials">
        <div className="test-grid">
          {sample.map((review) => <TestimonialCard key={review.id} review={review} />)}
        </div>
      </section>

      <OrnamentDivider />
      <SectionHeader eyebrow="ReviewCard">آراء <span>العملاء</span></SectionHeader>
      <section className="reviews-section">
        <div className="reviews-grid">
          {sample.map((review) => <ReviewCard key={review.id} review={review} />)}
        </div>
      </section>

      <SectionHeader eyebrow="Spinner">التحميل</SectionHeader>
      <Spinner />

      <SectionHeader eyebrow="Toast / ThanksOverlay">مكونات <span>تفاعلية</span></SectionHeader>
      <ComponentDemos />
    </>
  );
}
