"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { formatPrice } from "@/lib/format";
import { PAGE_SIZE, PRICE_MAX, SORT_OPTIONS } from "@/lib/shop";

// Client half of the shop, ported from static-frontend/js/shop.js.
// Django serves one page of products; price, search and sort apply to that
// page in the browser, exactly like static. Only page changes hit the server.

const flagFirst = (flag) => (a, b) => Number(flag(b)) - Number(flag(a));
const SORTERS = {
  featured: flagFirst((p) => Boolean(p.is_featured)),
  new: flagFirst((p) => Boolean(p.is_new)),
  bestseller: flagFirst((p) => String(p.badge || "").toLowerCase() === "bestseller"),
  price_asc: (a, b) => Number(a.price) - Number(b.price),
  price_desc: (a, b) => Number(b.price) - Number(a.price),
};

function pageWindow(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = [1];
  if (current > 3) pages.push("…");
  for (let p = Math.max(2, current - 1); p <= Math.min(total - 1, current + 1); p++) pages.push(p);
  if (current < total - 2) pages.push("…");
  pages.push(total);
  return pages;
}

function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/**
 * @param products  the current Django page (list-serializer items)
 * @param count     total product count across all pages
 * @param page      current page number
 * @param initialSort sort from ?sort= (footer deep links)
 * @param failed    true when Django could not be reached
 */
export function ShopBrowser({ products, count, page, initialSort, failed }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [sort, setSort] = useState(initialSort);
  // A footer link (/shop?sort=new) clicked while already on the shop changes
  // the prop without remounting; follow it.
  const [sortFromUrl, setSortFromUrl] = useState(initialSort);
  if (initialSort !== sortFromUrl) {
    setSortFromUrl(initialSort);
    setSort(initialSort);
  }
  const [priceMax, setPriceMax] = useState(PRICE_MAX);
  const [query, setQuery] = useState("");
  const [view, setView] = useState("grid");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const search = useDebounced(query.trim().toLowerCase(), 300);

  const items = useMemo(() => {
    let list = products.filter((p) => Number(p.price) <= priceMax);
    if (search) {
      list = list.filter((p) =>
        `${p.name_ar || p.name || ""}\n${p.origin || ""}`.toLowerCase().includes(search),
      );
    }
    return [...list].sort(SORTERS[sort]);
  }, [products, priceMax, search, sort]);

  // Close the mobile drawer with Escape.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e) => e.key === "Escape" && setDrawerOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  function shopUrl(nextPage, nextSort = sort) {
    const params = new URLSearchParams();
    if (nextSort !== "featured") params.set("sort", nextSort);
    if (nextPage > 1) params.set("page", String(nextPage));
    const qs = params.toString();
    return qs ? `/shop?${qs}` : "/shop";
  }

  function changeSort(value) {
    setSort(value);
    // Keep ?sort= shareable without a server round-trip.
    window.history.replaceState(null, "", shopUrl(page, value));
  }

  function goToPage(nextPage) {
    startTransition(() => router.push(shopUrl(nextPage), { scroll: false }));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function reset() {
    setPriceMax(PRICE_MAX);
    setQuery("");
    setSort("featured");
    if (page !== 1) startTransition(() => router.push("/shop", { scroll: false }));
    else window.history.replaceState(null, "", "/shop");
  }

  const totalPages = Math.ceil(count / PAGE_SIZE);

  let countText = items.length ? `${items.length} منتج` : "لا توجد منتجات";
  let body;
  if (isPending) {
    countText = "جاري التحميل…";
    body = <div className="product-grid"><div className="spinner" role="status" aria-label="جارٍ التحميل…" /></div>;
  } else if (failed) {
    countText = "";
    body = <div className="product-grid"><p className="section-empty-msg">تعذّر تحميل المنتجات، يرجى المحاولة مجدداً.</p></div>;
  } else if (!items.length) {
    body = <div className="product-grid"><p className="section-empty-msg">لا توجد منتجات تطابق بحثك.</p></div>;
  } else {
    body = (
      <div className={view === "list" ? "product-list" : "product-grid"}>
        {items.map((product, i) => <ProductCard key={product.id} product={product} priority={i < 4} />)}
      </div>
    );
  }

  return (
    <div className="shop-layout">
      <button
        type="button"
        className="mobile-filter-toggle"
        aria-label="فتح التصفية"
        aria-expanded={drawerOpen}
        aria-controls="shop-sidebar"
        onClick={() => setDrawerOpen(true)}
      >
        <span aria-hidden="true">⊟</span> تصفية
      </button>

      <div className={`sidebar-backdrop${drawerOpen ? " visible" : ""}`} onClick={() => setDrawerOpen(false)} />

      <aside className={`shop-sidebar${drawerOpen ? " open" : ""}`} id="shop-sidebar">
        <div className="sidebar-header">
          <span className="sidebar-title">تصفية النتائج</span>
          <button type="button" className="sidebar-close" aria-label="إغلاق" onClick={() => setDrawerOpen(false)}>✕</button>
        </div>

        <div className="filter-section">
          <label className="filter-label" htmlFor="price-range">السعر الأقصى</label>
          <input
            type="range"
            id="price-range"
            className="price-range"
            min="0"
            max={PRICE_MAX}
            step="500"
            value={priceMax}
            onChange={(e) => setPriceMax(Number(e.target.value))}
          />
          <div className="price-range-labels">
            <span>0 DA</span>
            <span>{formatPrice(priceMax)}</span>
          </div>
        </div>

        <button type="button" className="filter-reset-btn" onClick={reset}>إعادة تعيين الفلاتر</button>
      </aside>

      <main className="shop-main">
        <div className="shop-toolbar">
          <p className="result-count" aria-live="polite">{countText}</p>
          <div className="toolbar-controls">
            <div className="view-toggle">
              <button type="button" className={`view-btn${view === "grid" ? " active" : ""}`} aria-label="عرض شبكي" aria-pressed={view === "grid"} onClick={() => setView("grid")}>⊞</button>
              <button type="button" className={`view-btn${view === "list" ? " active" : ""}`} aria-label="عرض قائمة" aria-pressed={view === "list"} onClick={() => setView("list")}>☰</button>
            </div>
            <select className="sort-select" aria-label="ترتيب حسب" value={sort} onChange={(e) => changeSort(e.target.value)}>
              {SORT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="toolbar-search">
            <input
              type="text"
              className="text-filter"
              placeholder="ابحث عن قطعة…"
              aria-label="ابحث عن قطعة"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {body}

        {totalPages > 1 && (
          <nav className="pagination" aria-label="صفحات المنتجات">
            <button type="button" className="page-btn" disabled={page <= 1 || isPending} onClick={() => goToPage(page - 1)}>‹ السابق</button>
            {pageWindow(page, totalPages).map((p, i) =>
              p === "…" ? (
                <span key={`gap-${i}`} className="page-ellipsis">…</span>
              ) : (
                <button
                  type="button"
                  key={p}
                  className={`page-btn${p === page ? " active" : ""}`}
                  aria-current={p === page ? "page" : undefined}
                  disabled={isPending}
                  onClick={p === page ? undefined : () => goToPage(p)}
                >
                  {p}
                </button>
              ),
            )}
            <button type="button" className="page-btn" disabled={page >= totalPages || isPending} onClick={() => goToPage(page + 1)}>التالي ›</button>
          </nav>
        )}
      </main>
    </div>
  );
}
