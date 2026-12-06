"use client";

// Browser-side cart operations against Django, shared by the product page,
// product-card quick-add and the cart resync. Django stays the source of
// truth; localStorage only keeps the cart id and the badge count.
import { djangoJson } from "@/lib/browser-api";
import { clearCartIdentity, getOrCreateSessionKey, setCartCount, setCartId } from "@/lib/cart-store";

export const itemCount = (cart) => (cart?.items || []).reduce((sum, item) => sum + item.quantity, 0);

/** Same variant = same product + size + colour. Django stores empty variants as null. */
export const isSameLine = (item, productId, size, color) =>
  item.product === productId && (item.selected_size || "") === (size || "") && (item.selected_color || "") === (color || "");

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
 * Quick order: make this product's line hold exactly `quantity` units.
 * Idempotent — retrying after a failed order submission never inflates the quantity.
 */
export async function setLineQuantity(productId, quantity, size = "", color = "") {
  const cart = await ensureCart();
  const line = (cart.items || []).find((item) => isSameLine(item, productId, size, color));
  if (!line) {
    await djangoJson(`/cart/${cart.id}/items/`, {
      method: "POST",
      body: { product_id: productId, quantity, selected_size: size || "", selected_color: color || "" },
    });
  } else if (line.quantity !== quantity) {
    await djangoJson(`/cart/items/${line.id}/`, { method: "PATCH", body: { quantity } });
  }
  return reloadCart(cart.id);
}

/**
 * Move a cart line to another size/colour, keeping its quantity. Django can only
 * change a line's quantity, so this removes the line and adds the new variant
 * (Django merges it into an identical line if one exists). Removing first means
 * a failure can lose the line but never leave both variants in the cart.
 */
export async function switchLineVariant(cartId, line, productId, size = "", color = "") {
  await djangoJson(`/cart/items/${line.id}/delete/`, { method: "DELETE" });
  await djangoJson(`/cart/${cartId}/items/`, {
    method: "POST",
    body: { product_id: productId, quantity: line.quantity, selected_size: size || "", selected_color: color || "" },
  });
  return reloadCart(cartId);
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
