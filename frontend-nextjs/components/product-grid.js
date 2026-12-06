import { ProductCard } from "@/components/product-card";

/**
 * Static `.product-grid` (4 / 2 / 1 columns from main.css). The first
 * `priorityCount` cards (one desktop row) load eagerly for LCP.
 */
export function ProductGrid({ products = [], priorityCount = 4, className = "" }) {
  return (
    <div className={`product-grid${className ? ` ${className}` : ""}`}>
      {products.map((product, index) => (
        <ProductCard key={product.id} product={product} priority={index < priorityCount} />
      ))}
    </div>
  );
}
