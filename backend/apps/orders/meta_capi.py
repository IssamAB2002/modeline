"""Server-side Meta Conversions API calls.

Kept deliberately separate from the Pixel: the browser fires the same events
via pixel.js, with event_id `purchase_<order_number>` or `lead_<draft id>`.
Every event sent from here reuses that exact id so Meta's dedup collapses the
pair into one conversion instead of counting it twice.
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
    try:
        cache.set(
            _context_key(order_number),
            {"page_url": own_page_url(page_url), "visitor_id": visitor_id[:64]},
            CONTEXT_TTL,
        )
    except Exception:
        logger.warning("Could not keep Meta context for order %s", order_number, exc_info=True)


def own_page_url(url):
    """A Referer from another site says nothing about where the event happened."""
    return url[:1000] if url.startswith(settings.SITE_URL.rstrip("/") + "/") else ""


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


def _user_data(*, phone, full_name, wilaya, baladia, visitor_id, client_ip, user_agent, fbp, fbc):
    """Customer values are hashed; the browser details must be sent as they are."""
    words = [word for word in map(_letters, full_name.split()) if word]
    city = baladia or wilaya
    values = {
        "ph": _normalize_phone(phone),
        "fn": words[0] if words else "",
        "ln": "".join(words[1:]),
        "ct": _letters(city),
        "st": _letters(wilaya),
        "country": "dz",
        # Same id the browser pixel sends (frontend-nextjs/lib/meta-match.js).
        "external_id": visitor_id,
    }
    data = {key: [_sha256(value)] for key, value in values.items() if value}
    # Left out when unknown (orders converted from a draft may lack them).
    browser = {"client_ip_address": client_ip, "client_user_agent": user_agent, "fbp": fbp, "fbc": fbc}
    data.update({key: value for key, value in browser.items() if value})
    return data


def _fallback_url(items):
    """Used when the page isn't known, e.g. a draft that staff turned into an order."""
    products = {item.product_id for item in items if item.product_id}
    path = f"/product/{products.pop()}" if len(products) == 1 else "/cart"
    return settings.SITE_URL.rstrip("/") + path


def _configured():
    return bool(settings.META_PIXEL_ID and settings.META_CAPI_ACCESS_TOKEN)


def send_purchase_event(order, *, client_ip, user_agent, fbp, fbc):
    """Fire a Purchase event for `order`. No-op if Meta CAPI isn't configured.

    Runs off the request path (called from a Celery task), so it takes plain
    request-derived values rather than the `request` object itself — `request`
    isn't serializable onto the task queue.
    """
    if not _configured():
        return

    context = cache.get(_context_key(order.order_number)) or {}
    items = list(order.items.all())
    _send(
        "Purchase",
        f"order {order.order_number}",
        event_id=f"purchase_{order.order_number}",
        page_url=context.get("page_url") or _fallback_url(items),
        user_data=_user_data(
            phone=order.phone,
            full_name=order.full_name,
            wilaya=order.wilaya_ref.name_fr if order.wilaya_ref else order.city,
            baladia=order.baladia_ref.name_fr if order.baladia_ref else "",
            visitor_id=context.get("visitor_id", ""),
            client_ip=client_ip, user_agent=user_agent, fbp=fbp, fbc=fbc,
        ),
        value=order.grand_total_da,
        items=items,
    )


def send_lead_event(draft, *, page_url):
    """Fire a Lead event for a shopper who left a valid phone (a draft order)."""
    if not _configured():
        return

    items = list(draft.items.all())
    _send(
        "Lead",
        f"draft {draft.pk}",
        event_id=f"lead_{draft.pk}",
        page_url=page_url or _fallback_url(items),
        user_data=_user_data(
            phone=draft.phone,
            full_name=draft.full_name,
            wilaya=draft.wilaya.name_fr if draft.wilaya else "",
            baladia=draft.baladia.name_fr if draft.baladia else "",
            visitor_id=draft.session_key,
            client_ip=draft.client_ip, user_agent=draft.user_agent, fbp=draft.fbp, fbc=draft.fbc,
        ),
        value=draft.subtotal_da,  # delivery isn't chosen yet
        items=items,
    )


def _send(event_name, ref, *, event_id, page_url, user_data, value, items):
    payload = {
        "data": [
            {
                "event_name": event_name,
                "event_time": int(time.time()),
                "event_id": event_id,
                "action_source": "website",
                "event_source_url": page_url,
                "user_data": user_data,
                "custom_data": {
                    "currency": "DZD",
                    "value": float(value),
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
            GRAPH_URL.format(pixel_id=settings.META_PIXEL_ID),
            params={"access_token": settings.META_CAPI_ACCESS_TOKEN},
            json=payload,
            timeout=5,
        )
    except requests.RequestException:
        logger.exception("Meta CAPI %s event failed for %s", event_name, ref)
        raise

    if resp.status_code >= 500:
        logger.warning("Meta CAPI server error for %s: %s %s", ref, resp.status_code, resp.text)
        resp.raise_for_status()
    elif resp.status_code >= 400:
        # Client-side rejection (bad payload, revoked token, ...) — retrying
        # won't fix it, so log and move on instead of burning retries.
        logger.warning(
            "Meta CAPI rejected %s event for %s (not retrying): %s %s",
            event_name, ref, resp.status_code, resp.text,
        )
    else:
        try:
            body = resp.json()
        except ValueError:
            body = {}
        logger.info(
            "Meta CAPI %s accepted for %s: events_received=%s fbtrace_id=%s sent=%s%s",
            event_name, ref, body.get("events_received"), body.get("fbtrace_id"),
            ",".join(sorted(user_data)),  # field names only, never values
            " [TEST EVENT]" if test_event_code else "",
        )
