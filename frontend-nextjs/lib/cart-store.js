"use client";

import { useSyncExternalStore } from "react";

const CART_ID_KEY = "bb_cart_id";
const SESSION_KEY = "bb_session_key";
const EMPTY_SNAPSHOT = { cartId: null, count: 0 };
let snapshot = EMPTY_SNAPSHOT;
const subscribers = new Set();

function readSnapshot() {
  if (typeof window === "undefined") return EMPTY_SNAPSHOT;
  const cartId = window.localStorage.getItem(CART_ID_KEY);
  const rawCount = window.localStorage.getItem("bb_cart_count");
  return { cartId: cartId ? Number(cartId) : null, count: rawCount ? Number(rawCount) : 0 };
}

function publish() {
  snapshot = readSnapshot();
  subscribers.forEach((subscriber) => subscriber());
}

function subscribe(callback) {
  snapshot = readSnapshot();
  subscribers.add(callback);
  if (typeof window !== "undefined") {
    window.addEventListener("storage", publish);
  }
  return () => {
    subscribers.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", publish);
    }
  };
}

export function useCartSnapshot() {
  return useSyncExternalStore(subscribe, () => snapshot, () => EMPTY_SNAPSHOT);
}

export function getOrCreateSessionKey() {
  let key = window.localStorage.getItem(SESSION_KEY);
  if (!key) {
    key = window.crypto.randomUUID();
    window.localStorage.setItem(SESSION_KEY, key);
  }
  return key;
}

export function setCartId(cartId) {
  if (cartId == null) window.localStorage.removeItem(CART_ID_KEY);
  else window.localStorage.setItem(CART_ID_KEY, String(cartId));
  publish();
}

export function setCartCount(count) {
  window.localStorage.setItem("bb_cart_count", String(Math.max(0, Number(count) || 0)));
  publish();
}

export function clearCartIdentity() {
  window.localStorage.removeItem(CART_ID_KEY);
  window.localStorage.removeItem("bb_cart_count");
  publish();
}
