"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addLine, createDirectCart, syncCartCount } from "@/lib/cart-actions";
import {
  hubLabel, orderErrorMessage, shippingPrice,
  submitOrder, useDeliveryAreas, validateDelivery,
} from "@/lib/checkout";
import { useDraftOrder } from "@/lib/draft-order";
import { formatPrice } from "@/lib/format";
import { AVAILABILITY, BADGE_AR, buildSlides, priceFor, productBadge } from "@/lib/product";
import { trackAddToCart, trackInitiateCheckout, trackViewContent } from "@/lib/pixel";
import {
  trackAddToCart as ttAddToCart,
  trackInitiateCheckout as ttInitiateCheckout,
  trackViewContent as ttViewContent,
} from "@/lib/tiktok";
import { useToast } from "@/components/toast";
import { PhoneField } from "@/components/phone-field";
import { ThanksOverlay, useThanksMessage } from "@/components/thanks-overlay";
import { ProductGallery } from "@/components/product-gallery";
import { ProductTabs } from "@/components/product-tabs";
import { VariantPicker } from "@/components/variant-picker";

// Product page body: gallery + info column with the inline quick-order form,
// tabs, sticky mobile order bar and thanks overlay. Ported from static
// product.js + order-form.js. The hero and related products are rendered by
// the server page (app/product/[id]/page.js).

const EMPTY_FIELDS = { name: "", phone: "", wilayaId: "", baladiaId: "", hubId: "" };
const DASH = "—";
const DEFAULT_MIN_DELIVERY = { home: 350, desk: 350 };
const scrollToId = (id, block = "start") =>
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block });

/** The checkout's product row: what "تأكيد الطلب" will order. */
function QuickOrderLine({ name, image, meta, quantity, total, disabled, onQuantity }) {
  return (
    <div className="qo-item">
      {image && <img className="qo-item-img" src={image} alt="" loading="lazy" />}
      <div className="qo-item-info">
        <div className="qo-item-name">{name}</div>
        <div className="qo-item-meta">{meta.length ? `${meta.join(" · ")} · ` : ""}الكمية: {quantity}</div>
      </div>
      <div className="qo-item-price">{formatPrice(total)}</div>
      <div className="qo-item-qty">
        <button type="button" className="qo-qty-btn" aria-label={`إنقاص كمية ${name}`} disabled={disabled || quantity <= 1} onClick={() => onQuantity(quantity - 1)}>−</button>
        <span className="qo-qty-val">{quantity}</span>
        <button type="button" className="qo-qty-btn" aria-label={`زيادة كمية ${name}`} disabled={disabled} onClick={() => onQuantity(quantity + 1)}>+</button>
      </div>
    </div>
  );
}

export function ProductExperience({ product, gadget = false, shippingText, minDelivery = DEFAULT_MIN_DELIVERY }) {
  const showToast = useToast();
  const router = useRouter();
  const thanksMessage = useThanksMessage();
  const slides = useMemo(() => buildSlides(product), [product]);
  // The starting (cheapest) price, as shown on cards and in link previews.
  const basePrice = parseFloat(product.price) || 0;
  const badge = productBadge(product);
  const sizes = product.sizes || [];
  const colors = product.colors || [];
  const avail = AVAILABILITY[product.availability];

  const [slideIndex, setSlideIndex] = useState(0);
  const [size, setSize] = useState("");
  const [color, setColor] = useState(null); // { name, id }
  const [optionError, setOptionError] = useState({ size: false, color: false });
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(""); // "" | "add" | "submit"
  const [shippingType, setShippingType] = useState("home");
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(null);
  const [stickyVisible, setStickyVisible] = useState(false);
  const [glow, setGlow] = useState(false);
  const [variantHint, setVariantHint] = useState(false); // gold glow on the checkout's picker
  const { wilayas, wilaya, baladias, hubs, loading: areasLoading } = useDeliveryAreas(fields.wilayaId);

  const inFlight = useRef(false);
  const viewTracked = useRef(false);
  const checkoutTracked = useRef(false);
  const formRef = useRef(null);
  const submitRef = useRef(null);
  const stickyBtnRef = useRef(null);
  // One-off cart behind "تأكيد الطلب", reused if the same order is retried.
  const directCart = useRef(null); // { key, cart } | null

  const colorName = color?.name || "";
  // Price of the current choice, or the lowest possible one until it's complete.
  const { price, oldPrice } = priceFor(product, size, colorName);
  const onSale = Boolean(oldPrice && oldPrice > price);
  const discount = onSale ? Math.floor(((oldPrice - price) / oldPrice) * 100) : 0;
  const hasVariants = sizes.length > 0 || colors.length > 0;
  const shipping = shippingPrice(wilaya, shippingType);

  useDraftOrder({
    active: busy !== "submit" && !order && product.in_stock,
    fields,
    shippingType,
    selection: { items: [{ product_id: product.id, quantity: qty, size, color: colorName }] },
  });

  // Keep the nav's cart badge in step with Django.
  useEffect(() => { syncCartCount(); }, []);

  // ViewContent once per product view.
  useEffect(() => {
    if (viewTracked.current) return;
    viewTracked.current = true;
    const payload = { id: product.id, name: product.name_ar, category: product.category?.name_ar || "", price: basePrice };
    trackViewContent(payload);
    ttViewContent(payload);
  }, [product, basePrice]);

  // The order button shakes once on page load and once on the first scroll.
  useEffect(() => {
    const shake = () => {
      const btn = stickyBtnRef.current;
      if (!btn) return;
      btn.classList.remove("pulse");
      void btn.offsetWidth; // restart the CSS animation
      btn.classList.add("pulse");
    };
    shake();
    // Listen only after the first shake ends, so the two never merge.
    const timer = setTimeout(() => window.addEventListener("scroll", shake, { once: true, passive: true }), 1800);
    return () => { clearTimeout(timer); window.removeEventListener("scroll", shake); };
  }, []);

  // Floating order bar: shown while the checkout's confirm button is out of view.
  // Form glow: once, the first time the form is 40% visible.
  useEffect(() => {
    const submit = submitRef.current;
    const form = formRef.current;
    if (!submit || !form || typeof IntersectionObserver === "undefined") return undefined;
    const barObserver = new IntersectionObserver(([entry]) => {
      setStickyVisible(!entry.isIntersecting);
    }, { threshold: 0 });
    const glowObserver = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setGlow(true);
        glowObserver.disconnect();
      }
    }, { threshold: 0.4 });
    barObserver.observe(submit);
    glowObserver.observe(form);
    return () => { barObserver.disconnect(); glowObserver.disconnect(); };
  }, []);

  /** InitiateCheckout once per page view, the first time the checkout is used. */
  function trackCheckoutOnce() {
    if (checkoutTracked.current) return;
    checkoutTracked.current = true;
    const payload = { items: [{ productId: product.id, qty }], total: price * qty };
    trackInitiateCheckout(payload);
    ttInitiateCheckout(payload);
  }

  function trackAdd(quantity) {
    const payload = { id: product.id, name: product.name_ar, price, qty: quantity };
    trackAddToCart(payload);
    ttAddToCart(payload);
  }

  const missingVariants = () => ({
    size: sizes.length > 0 && !size,
    color: colors.length > 0 && !color,
  });

  /** Scroll to the checkout's picker and replay its gold glow on every call. */
  function goToCheckoutPicker() {
    scrollToId("qo-variants", "center");
    setVariantHint(false);
    requestAnimationFrame(() => setVariantHint(true));
  }

  /**
   * Size/colour gate for "تأكيد الطلب" (static _requireVariantSelection): sends the
   * shopper to the picker inside the checkout, with the error state and a toast.
   */
  function requireVariants() {
    const { size: needsSize, color: needsColor } = missingVariants();
    if (!needsSize && !needsColor) return true;
    setOptionError({ size: needsSize, color: needsColor });
    const missing = [needsSize && "المقاس", needsColor && "اللون"].filter(Boolean).join(" و");
    showToast(`يُرجى اختيار ${missing} قبل إتمام الطلب.`);
    goToCheckoutPicker();
    return false;
  }

  function pickSize(name) {
    setSize(name);
    setOptionError((e) => ({ ...e, size: false }));
    setVariantHint(false);
  }

  function pickColor(c) {
    setColor({ name: c.name_ar, id: c.id });
    setOptionError((e) => ({ ...e, color: false }));
    setVariantHint(false);
  }

  // Floating "أطلب الآن": go to the checkout. If a size/colour is missing, land
  // on the checkout's picker and glow it (no error: the shopper hasn't done
  // anything wrong yet).
  function orderNow() {
    if (!product.in_stock) {
      showToast("هذا المنتج غير متوفر حالياً.");
      return;
    }
    const missing = missingVariants();
    if (missing.size || missing.color) goToCheckoutPicker();
    else scrollToId("quick-order");
  }

  /** "أضف إلى السلة": the only thing on this page that writes to the cart. */
  async function addToCart() {
    if (busy) return;
    if (!product.in_stock) {
      showToast("هذا المنتج غير متوفر حالياً.");
      return;
    }
    if (!requireVariants()) return;
    setBusy("add");
    try {
      await addLine(product.id, qty, size, colorName);
      trackAdd(qty);
      router.push("/cart");
    } catch {
      showToast("تعذّرت الإضافة، يُرجى المحاولة مجدداً.");
      setBusy("");
    }
  }

  // Orders exactly the choice on screen. Django builds orders from a cart, so
  // this uses a one-off one and leaves the shopper's own cart alone.
  async function confirmOrder(event) {
    event.preventDefault();
    if (inFlight.current || busy) return;
    setError("");
    if (!product.in_stock) {
      showToast("هذا المنتج غير متوفر حالياً.");
      return;
    }
    if (!requireVariants()) return;
    const problem = validateDelivery(fields, shippingType, { requireAddress: false });
    if (problem) {
      setError(problem);
      return;
    }

    inFlight.current = true;
    setBusy("submit");
    try {
      trackCheckoutOnce();
      const key = JSON.stringify([size, colorName, qty]);
      if (directCart.current?.key !== key) {
        directCart.current = { key, cart: await createDirectCart(product.id, qty, size, colorName) };
      }
      const { cart } = directCart.current;
      const placed = await submitOrder({
        cartId: cart.id,
        items: cart.items,
        shippingType,
        fields,
        wilaya,
        baladias,
        shipping,
        keepCart: true,
      });
      setOrder(placed);
    } catch (err) {
      setError(orderErrorMessage(err));
      inFlight.current = false;
      setBusy("");
    }
  }

  const set = (key) => (event) => setFields((f) => ({ ...f, [key]: event.target.value }));
  const metaRows = [
    product.origin && { key: "المنشأ", val: product.origin },
    product.material && { key: "الخامة", val: product.material },
    product.sku && { key: "رمز", val: product.sku },
  ].filter(Boolean);
  const subtotal = price * qty;
  const submitting = busy === "submit";

  return (
    <>
      <div className="product-layout" id="product-layout">
        <ProductGallery slides={slides} index={slideIndex} onIndex={setSlideIndex} badge={badge} />

        <div className="product-info-col" id="product-info">
          {badge && <span className={`pi-badge ${badge}`}>{BADGE_AR[badge] ?? badge}</span>}
          {/* h2: the page's h1 is the hero title (static had two h1s). */}
          <h2 className="pi-name">{product.name_ar}</h2>
          {product.origin && <div className="pi-origin">{product.origin}</div>}
          {product.short_description_ar && <p className="pi-short-desc">{product.short_description_ar}</p>}

          <div className="pi-price">
            {onSale && <span className="pi-price-old">{formatPrice(oldPrice)}</span>}
            <span className={`pi-price-current${onSale ? " on-sale" : ""}`}>{formatPrice(price)}</span>
            {discount ? <span className="pi-discount">-{discount}%</span> : null}
            <span className="pi-delivery">🚚 التوصيل من {formatPrice(Math.min(minDelivery.home, minDelivery.desk))}</span>
          </div>

          {/* Sizes only: the colour is picked once, in the checkout. */}
          <VariantPicker
            sizes={sizes}
            colors={[]}
            size={size}
            color={color}
            error={optionError}
            onSize={pickSize}
          />

          {avail && (
            <div className="pi-availability">
              <span className={`avail-dot${avail.dot ? ` ${avail.dot}` : ""}`} />
              <span className="avail-label">{avail.label}</span>
            </div>
          )}

          <form
            ref={formRef}
            className={`quick-order${glow ? " glow" : ""}`}
            id="quick-order"
            noValidate
            onSubmit={confirmOrder}
            onFocus={trackCheckoutOnce}
            aria-labelledby="qo-title"
          >
            <div className="quick-order-title" id="qo-title">إتمام الطلب</div>

            <div className="shipping-type-group" role="group" aria-label="طريقة التوصيل">
              <button type="button" className={`shipping-type-btn${shippingType === "home" ? " active" : ""}`} aria-pressed={shippingType === "home"} onClick={() => setShippingType("home")}>
                🏠 توصيل للبيت
              </button>
              <button type="button" className={`shipping-type-btn${shippingType === "desk" ? " active" : ""}`} aria-pressed={shippingType === "desk"} onClick={() => setShippingType("desk")}>
                📦 مكتب التوصيل (ZR Express)
              </button>
            </div>

            <div className={`cart-form-grid${shippingType === "desk" ? " desk-mode" : ""}`}>
              <div className="form-group full">
                <label className="form-label" htmlFor="qo-field-name">الاسم الكامل *</label>
                <input id="qo-field-name" className="cart-input" type="text" placeholder="أدخل اسمك الكامل" autoComplete="name" value={fields.name} onChange={set("name")} />
              </div>
              <PhoneField id="qo-field-phone" value={fields.phone} onChange={set("phone")} />
              <div className="form-group full">
                <label className="form-label" htmlFor="qo-field-wilaya">الولاية *</label>
                <select
                  id="qo-field-wilaya"
                  className="cart-input cart-select"
                  value={fields.wilayaId}
                  onChange={(e) => setFields((f) => ({ ...f, wilayaId: e.target.value, baladiaId: "", hubId: "" }))}
                >
                  <option value="">— اختر الولاية —</option>
                  {wilayas.map((w) => <option key={w.id} value={w.id}>({w.code}) {w.name_ar}</option>)}
                </select>
              </div>
              <div className="form-group full home-only">
                <label className="form-label" htmlFor="qo-field-baladia">البلدية *</label>
                <select id="qo-field-baladia" className="cart-input cart-select" value={fields.baladiaId} onChange={set("baladiaId")} disabled={areasLoading}>
                  <option value="">{areasLoading ? "جاري التحميل…" : "— اختر البلدية —"}</option>
                  {baladias.map((b) => <option key={b.id} value={b.id}>{b.name_ar}</option>)}
                </select>
              </div>
              <div className="form-group full desk-only">
                <label className="form-label" htmlFor="qo-field-hub">مكتب التوصيل *</label>
                <select id="qo-field-hub" className="cart-input cart-select" value={fields.hubId} onChange={set("hubId")} disabled={areasLoading}>
                  <option value="">{areasLoading ? "جاري التحميل…" : "— اختر المكتب —"}</option>
                  {hubs.map((h) => <option key={h.id} value={h.id}>{hubLabel(h)}</option>)}
                </select>
              </div>

              {hasVariants && (
                // Second copy of the size/colour picker, below the baladia (home)
                // or hub (desk) field, so the sticky button and the form never skip
                // the choice. Picks here never scroll the page.
                <div
                  className={`qo-variants${variantHint ? " hint" : ""}`}
                  id="qo-variants"
                  role="group"
                  aria-label="اختيارات المنتج"
                  onAnimationEnd={(e) => { if (e.target === e.currentTarget) setVariantHint(false); }}
                >
                  <div className="qo-variants-title">اختيارات المنتج</div>
                  <VariantPicker
                    idPrefix="qo-"
                    sizes={sizes}
                    colors={colors}
                    size={size}
                    color={color}
                    error={optionError}
                    onSize={pickSize}
                    onColor={pickColor}
                  />
                </div>
              )}
            </div>

            {error && <div className="form-error" role="alert">{error}</div>}

            <div className="quick-order-items">
              {product.in_stock && (
                <QuickOrderLine
                  name={product.name_ar}
                  image={slides.find((s) => s.type === "image")?.url}
                  meta={[size, colorName].filter(Boolean)}
                  quantity={qty}
                  total={subtotal}
                  disabled={busy !== ""}
                  onQuantity={setQty}
                />
              )}
            </div>

            <div className="quick-order-breakdown" aria-live="polite">
              <div className="qo-row">
                <span>المنتجات</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              <div className="qo-row">
                <span>التوصيل</span>
                <span>{shipping != null ? formatPrice(shipping) : `من ${formatPrice(minDelivery[shippingType])}`}</span>
              </div>
            </div>

            <div className="quick-order-summary">
              <span>الإجمالي</span>
              <span>{shipping == null ? DASH : formatPrice(subtotal + shipping)}</span>
            </div>

            <button ref={submitRef} type="submit" className="cart-place-order-btn" disabled={busy !== ""}>
              {submitting ? "..." : `تأكيد الطلب × ${qty}`}
            </button>
            {/* Gadget pages are walled off from the store, so no way into its cart. */}
            {!gadget && (
              <button type="button" className="qo-add-cart-btn" disabled={busy !== ""} onClick={addToCart}>
                {busy === "add" ? "..." : "أضف إلى السلة"}
              </button>
            )}
          </form>

          {metaRows.length > 0 && (
            <div className="pi-meta">
              {metaRows.map((row) => (
                <div className="pi-meta-row" key={row.key}>
                  <span className="pi-meta-key">{row.key}</span>
                  <span className="pi-meta-val">{row.val}</span>
                </div>
              ))}
            </div>
          )}

          <ProductTabs product={product} wilayas={wilayas} shippingText={shippingText} />
        </div>
      </div>

      <div className={`pi-sticky-bar${stickyVisible ? " visible" : ""}`} aria-hidden={!stickyVisible}>
        <span className="pi-sticky-price">{formatPrice(price)}</span>
        <button
          ref={stickyBtnRef}
          type="button"
          className="pi-atc-btn"
          tabIndex={stickyVisible ? 0 : -1}
          onClick={orderNow}
        >
          أطلب الآن
        </button>
      </div>

      {gadget ? (
        // Gadget pages are a dead end: stay on this page instead of linking into the store.
        <ThanksOverlay
          order={order}
          message={thanksMessage}
          duration={4000}
          reload
          buttonLabel="إغلاق"
          redirectNote="سيتم تحديث الصفحة تلقائياً خلال لحظات…"
        />
      ) : (
        <ThanksOverlay order={order} message={thanksMessage} duration={4000} href="/shop" />
      )}
    </>
  );
}
