"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { djangoJson } from "@/lib/browser-api";
import { addLine, isSameLine, reloadCart, setLineQuantity, switchLineVariant, syncCartCount } from "@/lib/cart-actions";
import {
  cartSubtotal, hubLabel, orderErrorMessage, pixelItems, shippingPrice,
  submitOrder, useDeliveryAreas, validateDelivery,
} from "@/lib/checkout";
import { formatPrice } from "@/lib/format";
import { AVAILABILITY, BADGE_AR, buildSlides, productBadge } from "@/lib/product";
import { trackAddToCart, trackInitiateCheckout, trackViewContent } from "@/lib/pixel";
import {
  trackAddToCart as ttAddToCart,
  trackInitiateCheckout as ttInitiateCheckout,
  trackViewContent as ttViewContent,
} from "@/lib/tiktok";
import { useToast } from "@/components/toast";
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
const scrollToId = (id, block = "start") =>
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block });

/**
 * One row in the quick-order list: a cart line, or (without onRemove) the
 * preview row of a product that isn't in the cart yet.
 */
function QuickOrderLine({ name, image, meta, quantity, total, disabled, onQuantity, onRemove }) {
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
      {onRemove && (
        <button type="button" className="qo-item-remove" aria-label={`إزالة ${name}`} disabled={disabled} onClick={onRemove}>×</button>
      )}
    </div>
  );
}

/** Placeholder row (same box as QuickOrderLine) while a size/colour pick is syncing with the cart. */
function QuickOrderLoading() {
  return (
    <div className="qo-item qo-item-loading" role="status" aria-label="جارٍ تحديث الطلب…">
      <span className="qo-item-spinner" aria-hidden="true" />
      <span className="qo-item-loading-text">جارٍ تحديث الطلب…</span>
    </div>
  );
}

export function ProductExperience({ product, gadget = false, shippingText }) {
  const showToast = useToast();
  const thanksMessage = useThanksMessage();
  const slides = useMemo(() => buildSlides(product), [product]);
  const price = parseFloat(product.price) || 0;
  const oldPrice = product.old_price ? parseFloat(product.old_price) : null;
  const onSale = Boolean(oldPrice && oldPrice > price);
  const badge = productBadge(product);
  const sizes = product.sizes || [];
  const colors = product.colors || [];
  const avail = AVAILABILITY[product.availability];

  const [slideIndex, setSlideIndex] = useState(0);
  const [size, setSize] = useState("");
  const [color, setColor] = useState(null); // { name, id }
  const [optionError, setOptionError] = useState({ size: false, color: false });
  const [qty, setQty] = useState(1);
  // undefined = loading, null = no active cart, object = active Django cart
  const [cart, setCart] = useState(undefined);
  const [busy, setBusy] = useState(""); // "" | "add" | "line" | "submit"
  const [shippingType, setShippingType] = useState("home");
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(null);
  const [stickyVisible, setStickyVisible] = useState(false);
  const [glow, setGlow] = useState(false);
  const [variantHint, setVariantHint] = useState(false); // gold glow on the checkout's picker
  const [variantLoading, setVariantLoading] = useState(false); // a size/colour pick is syncing with the cart
  const { wilayas, wilaya, baladias, hubs, loading: areasLoading } = useDeliveryAreas(fields.wilayaId);

  const inFlight = useRef(false);
  const viewTracked = useRef(false);
  const checkoutTracked = useRef(false);
  const actionsRef = useRef(null);
  const formRef = useRef(null);
  const stickyBtnRef = useRef(null);
  // Size/colour of the cart line this page view added ("أطلب الآن" or confirm).
  // When the shopper changes the choice afterwards, that line follows it.
  const pageLine = useRef(null); // { size, color } | null

  const items = cart?.items || [];
  const colorName = color?.name || "";
  const hasVariants = sizes.length > 0 || colors.length > 0;
  const myLine = items.find((item) => isSameLine(item, product.id, size, colorName)) || null;
  // Once this exact product/size/colour is in the cart, the stepper edits
  // that cart line, so the two never disagree (static _findMyCartItem).
  const shownQty = myLine ? myLine.quantity : qty;
  // Before the product is in the cart, the summary includes a price × qty preview.
  const subtotal = cartSubtotal(items) + (myLine ? 0 : price * qty);
  const shipping = shippingPrice(wilaya, shippingType);

  // Load the visitor's cart (also resyncs the badge).
  useEffect(() => {
    let live = true;
    syncCartCount().then((data) => { if (live) setCart(data); });
    return () => { live = false; };
  }, []);

  // The line this page added follows the size/colour choice, so switching
  // colour in the checkout after "أطلب الآن" never orders both colours. Runs
  // only when idle, so it never races "أطلب الآن", the stepper or confirm.
  // Lines from earlier visits are not touched.
  useEffect(() => {
    const added = pageLine.current;
    if (!added || busy || !cart) return;
    if (added.size === size && added.color === colorName) return;
    const line = (cart.items || []).find((item) => isSameLine(item, product.id, added.size, added.color));
    if (!line) { pageLine.current = null; return; } // removed with ×
    setBusy("line");
    setVariantLoading(true);
    switchLineVariant(cart.id, line, product.id, size, colorName)
      .then((next) => {
        pageLine.current = { size, color: colorName };
        setCart(next);
      })
      .catch(async () => {
        showToast("تعذّر تحديث الاختيار، يُرجى المحاولة مجدداً.");
        const next = await reloadCart(cart.id).catch(() => cart);
        const stillThere = (next.items || []).some((item) => isSameLine(item, product.id, added.size, added.color));
        if (stillThere) {
          // Old line kept: show its choice again so the page matches the cart.
          setSize(added.size);
          const old = colors.find((c) => c.name_ar === added.color);
          setColor(old ? { name: old.name_ar, id: old.id } : null);
        } else {
          pageLine.current = null; // line gone: confirm will add the current choice
        }
        setCart(next);
      })
      .finally(() => { setBusy(""); setVariantLoading(false); });
  }, [size, colorName, cart, busy, product.id, colors, showToast]);

  // ViewContent once per product view.
  useEffect(() => {
    if (viewTracked.current) return;
    viewTracked.current = true;
    const payload = { id: product.id, name: product.name_ar, category: product.category?.name_ar || "", price };
    trackViewContent(payload);
    ttViewContent(payload);
  }, [product, price]);

  // Sticky order bar: shown while the main order button is out of view, with
  // a pulse each time it appears. Form glow: once, the first time the form is
  // 40% visible.
  useEffect(() => {
    const actions = actionsRef.current;
    const form = formRef.current;
    if (!actions || !form || typeof IntersectionObserver === "undefined") return undefined;
    const barObserver = new IntersectionObserver(([entry]) => {
      const show = !entry.isIntersecting;
      setStickyVisible(show);
      const btn = stickyBtnRef.current;
      if (show && btn) {
        btn.classList.remove("pulse");
        void btn.offsetWidth; // restart the CSS animation
        btn.classList.add("pulse");
      }
    }, { threshold: 0 });
    const glowObserver = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setGlow(true);
        glowObserver.disconnect();
      }
    }, { threshold: 0.4 });
    barObserver.observe(actions);
    glowObserver.observe(form);
    return () => { barObserver.disconnect(); glowObserver.disconnect(); };
  }, []);

  /** InitiateCheckout once per page view, the first time the checkout is used. */
  function trackCheckoutOnce(cartItems) {
    if (checkoutTracked.current) return;
    checkoutTracked.current = true;
    const list = cartItems?.length ? pixelItems(cartItems) : [{ productId: product.id, qty }];
    const total = cartItems?.length ? cartSubtotal(cartItems) : price * qty;
    trackInitiateCheckout({ items: list, total });
    ttInitiateCheckout({ items: list, total });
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
   * Size/colour gate shared by "أطلب الآن" and "تأكيد الطلب" (static _requireVariantSelection).
   * Both send the shopper to the picker inside the checkout, with the error state and a toast.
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

  /**
   * Both pickers switch the gallery to this colour's image (if it has one).
   * Only the picker under the gallery also scrolls up to it on phones; a pick
   * inside the checkout never moves the page.
   */
  function pickColor(c, { scrollToImage }) {
    setColor({ name: c.name_ar, id: c.id });
    setOptionError((e) => ({ ...e, color: false }));
    setVariantHint(false);
    const idx =slides.findIndex((slide) => slide.colorId != null && slide.colorId === c.id);
    if (idx === -1) return;
    setSlideIndex(idx);
    if (scrollToImage && window.matchMedia("(max-width: 820px)").matches) scrollToId("main-image-wrap");
  }

  // Sticky "أطلب الآن": go to the checkout. If a size/colour is still missing,
  // land on the checkout's picker instead and glow it (no error: the shopper
  // hasn't done anything wrong yet).
  function stickyOrder() {
    const missing = missingVariants();
    if (!missing.size && !missing.color) {
      scrollToId("quick-order");
      return;
    }
    goToCheckoutPicker();
  }

  /** Change a cart line's quantity (0 removes it), then reload the cart. One change at a time. */
  async function changeLine(item, quantity) {
    if (busy) return;
    setBusy("line");
    try {
      if (quantity < 1) await djangoJson(`/cart/items/${item.id}/delete/`, { method: "DELETE" });
      else await djangoJson(`/cart/items/${item.id}/`, { method: "PATCH", body: { quantity } });
      const next = await reloadCart(cart.id);
      setCart(next);
      if (quantity < 1 && !next.items?.length) showToast("تمت إزالة المنتج من السلة.");
    } catch (err) {
      showToast(err?.status === 400 && err.data ? orderErrorMessage(err) : "تعذّر تحديث السلة، يُرجى المحاولة مجدداً.");
    } finally {
      setBusy("");
    }
  }

  function stepQty(delta) {
    const next = shownQty + delta;
    if (next < 1) return;
    if (myLine) changeLine(myLine, next);
    else setQty(next);
  }

  // "أطلب الآن": put the product in the cart and scroll to the form. If this
  // exact line is already in the cart it only scrolls, so a second tap never
  // doubles the quantity (the stepper edits the line instead).
  async function orderNow() {
    if (!product.in_stock) {
      showToast("هذا المنتج غير متوفر حالياً.");
      return;
    }
    if (!requireVariants()) return;
    scrollToId("quick-order");
    if (myLine || busy) return;
    await addThisLine();
  }

  /** Add this product (current size/colour/qty) to the cart. Never scrolls. */
  async function addThisLine({ fromPicker = false } = {}) {
    setBusy("add");
    if (fromPicker) setVariantLoading(true);
    try {
      const next = await addLine(product.id, qty, size, colorName);
      pageLine.current = { size, color: colorName };
      setCart(next);
      trackAdd(qty);
      trackCheckoutOnce(next.items);
    } catch {
      showToast("تعذّرت الإضافة، يُرجى المحاولة مجدداً.");
    } finally {
      setBusy("");
      setVariantLoading(false);
    }
  }

  // A pick in the checkout picker puts the product in the cart once the choice
  // is complete, so its line (with its own − / +) shows up right below the
  // picker. Runs only when idle and the cart is loaded. If this page already
  // added a line, the switch effect above moves it instead.
  const addRequested = useRef(false);
  useEffect(() => {
    if (!addRequested.current || busy || cart === undefined) return;
    const complete = (sizes.length === 0 || size) && (colors.length === 0 || color);
    if (!complete) return; // wait for the other choice
    addRequested.current = false;
    const added = pageLine.current;
    const addedStillInCart = added && items.some((item) => isSameLine(item, product.id, added.size, added.color));
    if (addedStillInCart || myLine || !product.in_stock) return;
    addThisLine({ fromPicker: true });
  });

  function pickInCheckout(pick) {
    pick();
    addRequested.current = true;
  }

  async function confirmOrder(event) {
    event.preventDefault();
    if (inFlight.current || busy) return;
    setError("");
    if (!product.in_stock && !myLine) {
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
      let current = cart;
      // The form is usable before "أطلب الآن" was ever tapped: add the line
      // first. setLineQuantity sets an exact quantity, so a retry after a
      // failed order never adds the product a second time.
      if (!myLine) {
        current = await setLineQuantity(product.id, qty, size, colorName);
        pageLine.current = { size, color: colorName };
        setCart(current);
        trackAdd(qty);
      }
      trackCheckoutOnce(current.items);
      const placed = await submitOrder({
        cartId: current.id,
        items: current.items,
        shippingType,
        fields,
        wilaya,
        baladias,
        shipping,
      });
      setOrder(placed);
      setCart(null);
      setQty(1);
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
  // While a pick moves this page's existing line to the new size/colour, that
  // row shows the spinner instead of the old choice.
  const switchingLine = variantLoading && pageLine.current
    ? items.find((item) => isSameLine(item, product.id, pageLine.current.size, pageLine.current.color))
    : null;
  const pending = busy === "add" || (cart === undefined && busy === "");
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
            {onSale && product.discount_percent ? <span className="pi-discount">-{product.discount_percent}%</span> : null}
          </div>

          <VariantPicker
            sizes={sizes}
            colors={colors}
            size={size}
            color={color}
            error={optionError}
            onSize={pickSize}
            onColor={(c) => pickColor(c, { scrollToImage: true })}
          />

          <div className="pi-actions" ref={actionsRef}>
            <div className="pi-qty">
              <button type="button" className="qty-btn" aria-label="تقليل" disabled={busy !== "" || shownQty <= 1} onClick={() => stepQty(-1)}>−</button>
              <span className="qty-display" aria-live="polite">{shownQty}</span>
              <button type="button" className="qty-btn" aria-label="زيادة" disabled={busy !== ""} onClick={() => stepQty(1)}>+</button>
            </div>
            <button type="button" className="pi-atc-btn" onClick={orderNow}>
              أطلب الآن — {formatPrice(price)}
            </button>
          </div>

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
            onFocus={() => trackCheckoutOnce(items)}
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
              <div className="form-group full">
                <label className="form-label" htmlFor="qo-field-phone">رقم الهاتف *</label>
                <input id="qo-field-phone" className="cart-input" type="tel" inputMode="tel" placeholder="0555 123 456" autoComplete="tel" value={fields.phone} onChange={set("phone")} />
              </div>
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
                    onSize={(name) => pickInCheckout(() => pickSize(name))}
                    onColor={(c) => pickInCheckout(() => pickColor(c, { scrollToImage: false }))}
                  />
                </div>
              )}
            </div>

            {error && <div className="form-error" role="alert">{error}</div>}

            <div className="quick-order-items">
              {items.map((item) => (
                switchingLine && item.id === switchingLine.id ? <QuickOrderLoading key={item.id} /> :
                <QuickOrderLine
                  key={item.id}
                  name={item.product_name_snapshot_ar || ""}
                  image={item.product_image_url}
                  meta={[item.selected_size, item.selected_color].filter(Boolean)}
                  quantity={item.quantity}
                  total={item.line_total}
                  disabled={busy !== ""}
                  onQuantity={(n) => changeLine(item, n)}
                  onRemove={() => changeLine(item, 0)}
                />
              ))}
              {variantLoading && !switchingLine && <QuickOrderLoading />}
              {/* No sizes/colours: show this product's row from the start, so the
                  quantity can be set here. Not in the cart until "أطلب الآن" or
                  confirm; the real cart row replaces it then. */}
              {!hasVariants && !myLine && cart !== undefined && product.in_stock && (
                <QuickOrderLine
                  name={product.name_ar}
                  image={slides.find((s) => s.type === "image")?.url}
                  meta={[]}
                  quantity={qty}
                  total={price * qty}
                  disabled={busy !== ""}
                  onQuantity={setQty}
                />
              )}
            </div>

            <div className="quick-order-breakdown" aria-live="polite">
              <div className="qo-row">
                <span>المنتجات</span>
                <span>{pending ? "..." : formatPrice(subtotal)}</span>
              </div>
              <div className="qo-row">
                <span>التوصيل</span>
                <span>{pending ? "..." : shipping == null ? DASH : formatPrice(shipping)}</span>
              </div>
            </div>

            <div className="quick-order-summary">
              <span>الإجمالي</span>
              <span>{pending ? "..." : shipping == null ? DASH : formatPrice(subtotal + shipping)}</span>
            </div>

            <button type="submit" className="cart-place-order-btn" disabled={busy !== "" || cart === undefined}>
              {submitting ? "..." : `تأكيد الطلب × ${shownQty}`}
            </button>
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
          onClick={stickyOrder}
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
