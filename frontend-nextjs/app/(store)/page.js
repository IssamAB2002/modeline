import Link from "next/link";
import { publicData, productsPage } from "@/lib/public-data";
import { getSettings } from "@/lib/settings";
import { ProductGrid } from "@/components/product-grid";
import { OrnamentDivider, SectionHeader } from "@/components/decor";
import { TestimonialCard } from "@/components/review-card";

// Markup follows static-frontend/index.html + js/home.js.

// Shown when Django returns no trust items (same as static home.js).
const TRUST_FALLBACK = [
  { icon: "✦", label: "شحن يومي", desc: "الطلبات المؤكدة قبل الساعة 14:00 تُشحن بعد الظهر" },
  { icon: "◈", label: "أصيل مضمون", desc: "كل قطعة موثّقة ومعتمدة للأصالة قبل وصولها إليك" },
  { icon: "⬡", label: "إرجاع سهل", desc: "إرجاع خلال 30 يوماً بدون تعقيدات على جميع المنتجات" },
  { icon: "◇", label: "الدفع عند الاستلام", desc: "الدفع عند الاستلام فقط — لا حاجة لبطاقة" },
];

export default async function HomePage() {
  const [s, trust, featured, reviews] = await Promise.all([
    getSettings(),
    publicData("/home/trust-strips/", []),
    productsPage("featured=true&page_size=8"),
    publicData("/about/reviews/?limit=3", []),
  ]);
  const trustItems = Array.isArray(trust) && trust.length ? trust : TRUST_FALLBACK;
  const products = featured.items.slice(0, 8);
  const testimonials = Array.isArray(reviews) ? reviews.slice(0, 3) : [];

  return (
    <div className="page-home">
      <section className="hero" id="home">
        <div className="hero-inner">
          <img src="/assets/image.png" alt="Modeline" className="hero-mark" />
          <div className="hero-eyebrow">{s.home_hero_eyebrow}</div>
          {/* ids kept: home.css styles the emphasis via span#hero-title-em */}
          <h1>
            <span id="hero-title-line1">{s.home_hero_title_line1}</span>{" "}
            <span id="hero-title-em">{s.home_hero_title_emphasis}</span>
            <br />
            <span id="hero-title-line3">{s.home_hero_title_line3}</span>
          </h1>
          <p className="hero-sub">{s.home_hero_subtitle}</p>
          <div className="hero-ctas">
            <a href="#collections" className="btn-primary">منتجاتنا المميزة</a>
            <Link href="/about" className="btn-ghost">قصتنا</Link>
          </div>
        </div>
        <div className="scroll-hint">مرر للأسفل للاستكشاف</div>
      </section>

      <OrnamentDivider />
      <SectionHeader eyebrow="وصل حديثاً">
        قطع <span>مختارة</span> هذا الموسم
      </SectionHeader>
      <section className="products-section" id="collections">
        {products.length ? (
          <ProductGrid products={products} />
        ) : (
          <div className="product-grid">
            <p className="section-empty-msg">لا توجد قطع مميزة متاحة بعد.</p>
          </div>
        )}
      </section>

      <section className="trust-strip">
        {trustItems.map((item, i) => (
          <div className="trust-item" key={item.id ?? i}>
            <span className="trust-icon">{item.icon}</span>
            <span className="trust-label">{item.label_ar || item.label || ""}</span>
            <p className="trust-desc">{item.description_ar || item.desc || ""}</p>
          </div>
        ))}
      </section>

      <OrnamentDivider />
      <SectionHeader eyebrow="آراء">
        كلمات من <span>عملائنا</span>
      </SectionHeader>
      <section className="testimonials">
        <div className="test-grid">
          {testimonials.length ? (
            testimonials.map((review, i) => <TestimonialCard key={review.id ?? i} review={review} />)
          ) : (
            <p className="section-empty-msg">لا توجد شهادات بعد.</p>
          )}
        </div>
      </section>

      <section className="newsletter" id="newsletter">
        <img src="/assets/image.png" alt="Modeline" className="newsletter-mark" />
        <h2 className="newsletter-title">
          استلم <span>قطع نادرة</span>
          <br />
          قبل الجميع
        </h2>
        <p className="newsletter-sub">انضم إلى نادينا — وصل حديثاً، مجلات موسمية، وعروض حصرية تصل إلى بريدك.</p>
        <Link href="/contact" className="newsletter-contact-btn">اتصل بنا</Link>
      </section>
    </div>
  );
}
