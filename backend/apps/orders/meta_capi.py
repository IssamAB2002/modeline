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

logger = logging.getLogger(__name__)

GRAPH_URL = "https://graph.facebook.com/v25.0/{pixel_id}/events"


def _sha256(value):
    return hashlib.sha256(value.strip().lower().encode("utf-8")).hexdigest()


def _normalize_phone(phone):
    digits = "".join(ch for ch in phone if ch.isdigit())
    if digits.startswith("213"):
        return "+" + digits
    if digits.startswith("0"):
        return "+213" + digits[1:]
    return "+" + digits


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

    user_data = {
        "ph": [_sha256(_normalize_phone(order.phone))],
    }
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
            "Meta CAPI Purchase accepted for order %s: events_received=%s fbtrace_id=%s%s",
            order.order_number, body.get("events_received"), body.get("fbtrace_id"),
            " [TEST EVENT]" if test_event_code else "",
        )
