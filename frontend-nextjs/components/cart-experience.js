"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { djangoJson } from "@/lib/browser-api";
import { clearCartIdentity, setCartCount } from "@/lib/cart-store";
import { itemCount, reloadCart } from "@/lib/cart-actions";
import {
  cartSubtotal, hubLabel, orderErrorMessage, pixelItems, shippingPrice,
  submitOrder, useDeliveryAreas, validateDelivery,
} from "@/lib/checkout";
import { useDraftOrder } from "@/lib/draft-order";
import { formatPrice } from "@/lib/format";
import { trackInitiateCheckout } from "@/lib/pixel";
import { trackInitiateCheckout as ttInitiateCheckout } from "@/lib/tiktok";
import { useToast } from "@/components/toast";
import { PhoneField } from "@/components/phone-field";
import { ThanksOverlay, useThanksMessage } from "@/components/thanks-overlay";

// Cart + checkout, ported from static cart.html / cart-page.js. The hero and
// ornament are server-rendered by app/(store)/cart/page.js.

const EMPTY_FIELDS = { name: "", phone: "", wilayaId: "", baladiaId: "", hubId: "" };

/** Load the stored cart. Returns the active cart, null (no cart), or throws on network/server errors. */
async function loadStoredCart() {
  const id = Number(window.localStorage.getItem("bb_cart_id")) || null;
  if (!id) return null;
  try {
    const cart = await djangoJson(`/cart/${id}/`);
    if (cart.status !== "active") {
      clearCartIdentity();
      return null;
    }
    setCartCount(itemCount(cart));
    return cart;
  } catch (error) {
    if (error.status === 404) {
      clearCartIdentity();
      return null;
    }
    throw error;
  }
}

function CartItem({ item, disabled, onQuantity }) {
  const name = item.product_name_snapshot_ar || "";
  const meta = [
    item.selected_size ? `مقاس: ${item.selected_size}` : "",
    item.selected_color ? `لون: ${item.selected_color}` : "",
  ].filter(Boolean).join(" — ");

  return (
    <div className="cart-item">
      {item.product_image_url ? (
        <img className="cart-item-img" src={item.product_image_url} alt={name} loading="lazy" decoding="async" />
      ) : (
        <div className="cart-item-img" aria-hidden="true" />
      )}
      <div className="cart-item-info">
        <div className="cart-item-name">{name}</div>
        {meta && <div className="cart-item-meta"><span>{meta}</span></div>}
        <div className="cart-item-qty">
          <button type="button" className="qty-btn" aria-label={`تقليل كمية ${name}`} disabled={disabled} onClick={() => onQuantity(item, item.quantity - 1)}>−</button>
          <span className="qty-display" aria-live="polite">{item.quantity}</span>
          <button type="button" className="qty-btn" aria-label={`زيادة كمية ${name}`} disabled={disabled} onClick={() => onQuantity(item, item.quantity + 1)}>+</button>
        </div>
      </div>
      <div className="cart-item-right">
        <div className="cart-item-price">{formatPrice(item.line_total)}</div>
        <button type="button" className="cart-remove-btn" disabled={disabled} onClick={() => onQuantity(item, 0)}>حذف</button>
      </div>
    </div>
  );
}

export function CartExperience() {
  const showToast = useToast();
  const thanksMessage = useThanksMessage();
  // undefined = loading, null = no cart, object = active cart
  const [cart, setCart] = useState(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [shippingType, setShippingType] = useState("home");
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [order, setOrder] = useState(null);
  const inFlight = useRef(false);
  const checkoutTracked = useRef(false);
  const { wilayas, wilaya, baladias, hubs, loading: areasLoading } = useDeliveryAreas(fields.wilayaId);

  const load = useCallback(async () => {
    setLoadFailed(false);
    setCart(undefined);
    try {
      setCart(await loadStoredCart());
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const items = cart?.items || [];
  const subtotal = cartSubtotal(items);
  const shipping = shippingPrice(wilaya, shippingType);

  useDraftOrder({
    // `subtotal` is only here so a quantity change saves the draft again.
    active: !submitting && !order && items.length > 0,
    fields,
    shippingType,
    selection: { cart_id: cart?.id, subtotal },
  });

  // InitiateCheckout once per visit when the cart has items (static fired it on load).
  useEffect(() => {
    if (checkoutTracked.current || !items.length) return;
    checkoutTracked.current = true;
    const payload = { items: pixelItems(items), total: subtotal };
    trackInitiateCheckout(payload);
    ttInitiateCheckout(payload);
  }, [items, subtotal]);

  const set = (key) => (event) => setFields((f) => ({ ...f, [key]: event.target.value }));

  async function changeQuantity(item, quantity) {
    if (updating) return;
    setUpdating(true);
    try {
      if (quantity < 1) await djangoJson(`/cart/items/${item.id}/delete/`, { method: "DELETE" });
      else await djangoJson(`/cart/items/${item.id}/`, { method: "PATCH", body: { quantity } });
      setCart(await reloadCart(cart.id));
    } catch (err) {
      showToast(err?.status === 400 && err.data ? orderErrorMessage(err) : "تعذّر تحديث السلة، يُرجى المحاولة مجدداً.");
    } finally {
      setUpdating(false);
    }
  }

  async function placeOrder(event) {
    event.preventDefault();
    if (inFlight.current) return;
    setError("");
    const problem = validateDelivery(fields, shippingType, { requireAddress: false });
    if (problem) {
      setError(problem);
      return;
    }
    if (!cart || !items.length) {
      showToast("سلتك فارغة.");
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    try {
      const placed = await submitOrder({ cartId: cart.id, items, shippingType, fields, wilaya, baladias, shipping });
      setOrder(placed);
      setCart(null);
    } catch (err) {
      setError(orderErrorMessage(err));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const overlay = <ThanksOverlay order={order} message={thanksMessage} />;

  if (loadFailed) {
    return (
      <div className="cart-empty">
        <div className="cart-empty-icon" aria-hidden="true">◇</div>
        <h2 className="cart-empty-title">تعذّر تحميل السلة</h2>
        <p className="cart-empty-sub">حدث خطأ في الاتصال. يُرجى المحاولة مجدداً.</p>
        <button type="button" className="btn-primary" onClick={load}>إعادة المحاولة</button>
      </div>
    );
  }

  if (cart === null || (cart && !items.length)) {
    return (
      <>
        <div className="cart-empty">
          <div className="cart-empty-icon" aria-hidden="true">◇</div>
          <h2 className="cart-empty-title">سلتك فارغة</h2>
          <p className="cart-empty-sub">لم تضف أي منتجات بعد. تصفّح مجموعتنا وأضف ما يعجبك.</p>
          <Link href="/shop" className="btn-primary">تصفح المتجر</Link>
        </div>
        {overlay}
      </>
    );
  }

  const loading = cart === undefined;
  const dash = "—";

  return (
    <>
      <div className="cart-layout">
        <section className="cart-main">
          <div className="cart-panel">
            <div className="cart-panel-title">المنتجات في السلة</div>
            {loading ? (
              <div className="spinner" role="status" aria-label="جارٍ تحميل السلة…" />
            ) : (
              items.map((item) => <CartItem key={item.id} item={item} disabled={updating || submitting} onQuantity={changeQuantity} />)
            )}
          </div>

          <Link href="/shop" className="cart-continue-btn">← متابعة التسوق</Link>

          <form
            id="checkout-form"
            className={`cart-panel${shippingType === "desk" ? " desk-mode" : ""}`}
            onSubmit={placeOrder}
            noValidate
          >
            <div className="cart-panel-title">معلومات التوصيل</div>

            <div className="shipping-type-group" role="group" aria-label="طريقة التوصيل">
              <button type="button" className={`shipping-type-btn${shippingType === "home" ? " active" : ""}`} aria-pressed={shippingType === "home"} onClick={() => setShippingType("home")}>
                🏠 توصيل للبيت
              </button>
              <button type="button" className={`shipping-type-btn${shippingType === "desk" ? " active" : ""}`} aria-pressed={shippingType === "desk"} onClick={() => setShippingType("desk")}>
                📦 مكتب التوصيل
              </button>
            </div>

            <div className="cart-form-grid">
              <div className="form-group full">
                <label className="form-label" htmlFor="field-name">الاسم الكامل *</label>
                <input id="field-name" className="cart-input" type="text" placeholder="أدخل اسمك الكامل" autoComplete="name" value={fields.name} onChange={set("name")} />
              </div>

              <PhoneField id="field-phone" value={fields.phone} onChange={set("phone")} />

              <div className="form-group full">
                <label className="form-label" htmlFor="field-wilaya">الولاية *</label>
                <select
                  id="field-wilaya"
                  className="cart-input cart-select"
                  value={fields.wilayaId}
                  onChange={(e) => setFields((f) => ({ ...f, wilayaId: e.target.value, baladiaId: "", hubId: "" }))}
                >
                  <option value="">— اختر الولاية —</option>
                  {wilayas.map((w) => <option key={w.id} value={w.id}>({w.code}) {w.name_ar}</option>)}
                </select>
              </div>

              <div className="form-group full home-only">
                <label className="form-label" htmlFor="field-baladia">البلدية *</label>
                <select id="field-baladia" className="cart-input cart-select" value={fields.baladiaId} onChange={set("baladiaId")} disabled={areasLoading}>
                  <option value="">{areasLoading ? "جاري التحميل…" : "— اختر البلدية —"}</option>
                  {baladias.map((b) => <option key={b.id} value={b.id}>{b.name_ar}</option>)}
                </select>
              </div>

              <div className="form-group full desk-only">
                <label className="form-label" htmlFor="field-hub">مكتب التوصيل *</label>
                <select id="field-hub" className="cart-input cart-select" value={fields.hubId} onChange={set("hubId")} disabled={areasLoading}>
                  <option value="">{areasLoading ? "جاري التحميل…" : "— اختر المكتب —"}</option>
                  {hubs.map((h) => <option key={h.id} value={h.id}>{hubLabel(h)}</option>)}
                </select>
              </div>

            </div>

            {error && <div className="form-error" role="alert">{error}</div>}
          </form>
        </section>

        <aside className="cart-sidebar">
          <div className="cart-panel cart-summary-panel">
            <div className="cart-panel-title">ملخص الطلب</div>
            <div className="summary-rows" aria-live="polite">
              <div className="summary-row">
                <span>المجموع الجزئي</span>
                <span>{loading ? dash : formatPrice(subtotal)}</span>
              </div>
              <div className="summary-row">
                <span>رسوم التوصيل</span>
                <span>{shipping == null ? dash : shipping === 0 ? "مجاني" : formatPrice(shipping)}</span>
              </div>
              <div className="summary-row summary-total">
                <span>الإجمالي</span>
                <span id="total-val">{loading || shipping == null ? dash : formatPrice(subtotal + shipping)}</span>
              </div>
            </div>

            <button type="submit" form="checkout-form" className="cart-place-order-btn" disabled={loading || submitting || updating}>
              {submitting ? "..." : "تأكيد الطلب"}
            </button>
          </div>
        </aside>
      </div>
      {overlay}
    </>
  );
}
