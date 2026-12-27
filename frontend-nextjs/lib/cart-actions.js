"use client";

// Browser-side cart operations against Django, shared by the product page,
// product-card quick-add and the cart resync. Django stays the source of
// truth; localStorage only keeps the cart id and the badge count.
import { djangoJson } from "@/lib/browser-api";
import { clearCartIdentity, getOrCreateSessionKey, setCartCount, setCartId } from "@/lib/cart-store";

export const itemCount = (cart) => (cart?.items || []).reduce((sum, item) => sum + item.quantity, 0);

const storedCartId = () => Number(window.localStorage.getItem("bb_cart_id")) || null;

/** Return the visitor's active Django cart, creating one when missing, expired or converted. */
export async function ensureCart() {
  const id = storedCartId();
  if (id) {
    try {
      const cart = await djangoJson(`/cart/${id}/`);
      if (cart.status === "active") return cart;
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  const cart = await djangoJson("/cart/", { method: "POST", body: { session_key: getOrCreateSessionKey() } });
  setCartId(cart.id);
  return cart;
}

/** Re-read a cart from Django and update the badge count. */
export async function reloadCart(cartId) {
  const cart = await djangoJson(`/cart/${cartId}/`);
  setCartCount(itemCount(cart));
  return cart;
}

/** "Add to cart": adds `quantity` more units (Django merges into an existing identical line). */
export async function addLine(productId, quantity = 1, size = "", color = "") {
  const cart = await ensureCart();
  await djangoJson(`/cart/${cart.id}/items/`, {
    method: "POST",
    body: { product_id: productId, quantity, selected_size: size || "", selected_color: color || "" },
  });
  return reloadCart(cart.id);
}

/**
 * A one-off cart holding only this choice, for "order this product now". The
 * shopper's own cart (and its badge) is not touched.
 */
export async function createDirectCart(productId, quantity, size = "", color = "") {
  const cart = await djangoJson("/cart/", { method: "POST", body: { session_key: getOrCreateSessionKey() } });
  await djangoJson(`/cart/${cart.id}/items/`, {
    method: "POST",
    body: { product_id: productId, quantity, selected_size: size || "", selected_color: color || "" },
  });
  return djangoJson(`/cart/${cart.id}/`);
}

/**
 * Resync the badge from Django (#13): the stored count can be stale when the
 * cart expired, was converted into an order, or was changed in another tab.
 * Network errors leave the stored state alone.
 */
export async function syncCartCount() {
  const id = storedCartId();
  if (!id) {
    setCartCount(0);
    return null;
  }
  try {
    const cart = await djangoJson(`/cart/${id}/`);
    if (cart.status !== "active") {
      clearCartIdentity();
      return null;
    }
    setCartCount(itemCount(cart));
    return cart;
  } catch (error) {
    if (error.status === 404) clearCartIdentity();
    return null;
  }
}
