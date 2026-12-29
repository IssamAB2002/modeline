"""Server-side Meta Conversions API calls.

Kept deliberately separate from the Pixel: the browser already fires
Purchase via pixel.js with event_id `purchase_<order_number>`. Every event
sent from here reuses that exact id so Meta's dedup collapses the pair into
one conversion instead of counting the same order twice.
"""

import hashlib
import logging
import time

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

GRAPH_URL = "https://graph.facebook.com/v25.0/{pixel_id}/events"

# Browser details of an order that aren't stored on the Order itself. Kept in
# the cache, not passed as task arguments, so web and worker can be deployed
# in any order. Long enough to outlast every task retry.
CONTEXT_TTL = 60 * 60 * 24


def _context_key(order_number):
    return f"meta_ctx:{order_number}"


def remember_context(order_number, *, page_url="", visitor_id=""):
    """Never raises: tracking must not break an order."""
    if not settings.META_PIXEL_ID:
        return
    # A Referer from another site says nothing about where the order was placed.
    if not page_url.startswith(settings.SITE_URL.rstrip("/") + "/"):
        page_url = ""
    try:
        cache.set(
            _context_key(order_number),
            {"page_url": page_url[:1000], "visitor_id": visitor_id[:64]},
            CONTEXT_TTL,
        )
    except Exception:
        logger.warning("Could not keep Meta context for order %s", order_number, exc_info=True)


def _sha256(value):
    return hashlib.sha256(value.strip().lower().encode("utf-8")).hexdigest()


def _normalize_phone(phone):
    digits = "".join(ch for ch in phone if ch.isdigit())
    # Meta wants the country code and digits only: no "+", no leading zeros.
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith("0"):
        return "213" + digits[1:]
    return digits


def _letters(text):
    """Lowercase letters and digits only, the form Meta matches names and places on."""
    return "".join(ch for ch in (text or "").lower() if ch.isalnum())


def _customer_data(order, visitor_id):
    words = [word for word in map(_letters, order.full_name.split()) if word]
    wilaya = order.wilaya_ref.name_fr if order.wilaya_ref else order.city
    city = order.baladia_ref.name_fr if order.baladia_ref else wilaya
    values = {
        "ph": _normalize_phone(order.phone),
        "fn": words[0] if words else "",
        "ln": "".join(words[1:]),
        "ct": _letters(city),
        "st": _letters(wilaya),
        "country": "dz",
        # Same id the browser pixel sends (frontend-nextjs/lib/meta-match.js).
        "external_id": visitor_id,
    }
    return {key: [_sha256(value)] for key, value in values.items() if value}


def _fallback_url(items):
    """Used when the page isn't known, e.g. a draft that staff turned into an order."""
    products = {item.product_id for item in items if item.product_id}
    path = f"/product/{products.pop()}" if len(products) == 1 else "/cart"
    return settings.SITE_URL.rstrip("/") + path


def send_purchase_event(order, *, client_ip, user_agent, fbp, fbc):
    """Fire a Purchase event for `order`. No-op if Meta CAPI isn't configured.

    Runs off the request path (called from a Celery task), so it takes plain
    request-derived values rather than the `request` object itself — `request`
    isn't serializable onto the task queue.
    """
    pixel_id = settings.META_PIXEL_ID
    access_token = settings.META_CAPI_ACCESS_TOKEN
    if not pixel_id or not access_token:
        return

    context = cache.get(_context_key(order.order_number)) or {}
    user_data = _customer_data(order, context.get("visitor_id", ""))
    # Left out when unknown (orders converted from a draft may lack them).
    if client_ip:
        user_data["client_ip_address"] = client_ip
    if user_agent:
        user_data["client_user_agent"] = user_agent
    if fbp:
        user_data["fbp"] = fbp
    if fbc:
        user_data["fbc"] = fbc

    items = list(order.items.all())
    payload = {
        "data": [
            {
                "event_name": "Purchase",
                "event_time": int(time.time()),
                "event_id": f"purchase_{order.order_number}",
                "action_source": "website",
                "event_source_url": context.get("page_url") or _fallback_url(items),
                "user_data": user_data,
                "custom_data": {
                    "currency": "DZD",
                    "value": float(order.grand_total_da),
                    "content_ids": [str(item.product_id) for item in items],
                    "num_items": sum(item.quantity for item in items),
                    "content_type": "product",
                },
            }
        ],
    }

    test_event_code = settings.META_CAPI_TEST_EVENT_CODE
    if test_event_code:
        payload["test_event_code"] = test_event_code

    try:
        resp = requests.post(
            GRAPH_URL.format(pixel_id=pixel_id),
            params={"access_token": access_token},
            json=payload,
            timeout=5,
        )
    except requests.RequestException:
        logger.exception("Meta CAPI Purchase event failed for order %s", order.order_number)
        raise

    if resp.status_code >= 500:
        logger.warning(
            "Meta CAPI server error for order %s: %s %s",
            order.order_number, resp.status_code, resp.text,
        )
        resp.raise_for_status()
    elif resp.status_code >= 400:
        # Client-side rejection (bad payload, revoked token, ...) — retrying
        # won't fix it, so log and move on instead of burning retries.
        logger.warning(
            "Meta CAPI rejected Purchase event for order %s (not retrying): %s %s",
            order.order_number, resp.status_code, resp.text,
        )
    else:
        try:
            body = resp.json()
        except ValueError:
            body = {}
        logger.info(
            "Meta CAPI Purchase accepted for order %s: events_received=%s fbtrace_id=%s sent=%s%s",
            order.order_number, body.get("events_received"), body.get("fbtrace_id"),
            ",".join(sorted(user_data)),  # field names only, never values
            " [TEST EVENT]" if test_event_code else "",
        )
