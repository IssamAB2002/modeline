import Link from "next/link";
import { formatPrice } from "@/lib/format";
import { QuickAddButton } from "@/components/quick-add-button";

// Markup and classes match static components.js renderProductCard, without
// the rating row (ratings are removed, plan §1b).
const BADGE_AR = { sale: "تخفيض", new: "جديد", limited: "كمية محدودة", bestseller: "الأكثر مبيعاً" };
const BADGE_CLASS = { sale: "sale", new: "new-badge", limited: "limited", bestseller: "bestseller" };
const CARD_SIZES = "(min-width: 1024px) 280px, (min-width: 640px) 45vw, 90vw";

function badgeOf(product) {
  const raw = product.badge && product.badge !== "none" ? String(product.badge) : "";
  if (!raw) return null;
  const type = raw.toLowerCase();
  return { label: BADGE_AR[type] ?? raw, className: BADGE_CLASS[type] ?? "" };
}

/**
 * @param product Django list-serializer product.
 * @param priority true for the first grid row: eager + high fetch priority (LCP).
 * @param quickAddRedirect false on the product page's related grid (toast only, as static).
 */
export function ProductCard({ product, priority = false, quickAddRedirect = true }) {
  const name = product.name_ar || product.name || "";
  const badge = badgeOf(product);
  const oldPrice = product.old_price ? Number(product.old_price) : null;
  const loading = priority ? { loading: "eager", fetchPriority: "high" } : { loading: "lazy" };
  const webpSrcset = product.image_webp_srcset || product.image_webp_url;

  return (
    <Link href={`/product/${product.id}`} className="product-card">
      <div className="product-img-wrap">
        {product.image_url ? (
          webpSrcset ? (
            <picture>
              <source srcSet={webpSrcset} sizes={CARD_SIZES} type="image/webp" />
              <img src={product.image_url} alt={name} decoding="async" {...loading} />
            </picture>
          ) : (
            <img src={product.image_url} alt={name} decoding="async" {...loading} />
          )
        ) : (
          <div style={{ width: "100%", height: "100%", background: "#e8dfc8" }} />
        )}
        {badge && <span className={`product-badge${badge.className ? ` ${badge.className}` : ""}`}>{badge.label}</span>}
        <QuickAddButton id={product.id} name={name} price={product.price} redirect={quickAddRedirect} hasOptions={product.has_options} />
      </div>
      <div className="product-content">
        <div className="product-info">
          <div className="product-name">{name}</div>
          <div className="product-origin">{product.origin || ""}</div>
          <div className="product-price">
            {oldPrice ? <span className="price-old">{formatPrice(oldPrice)}</span> : null}
            <span className={oldPrice ? "price-sale" : undefined}>
              {product.has_price_range ? "ابتداءً من " : ""}{formatPrice(product.price)}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
