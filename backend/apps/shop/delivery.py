"""Lowest delivery prices for the "من X" lines. Worked out by a Celery worker
and read from the cache, so a page view never scans the wilayas.
"""
import logging
from decimal import Decimal

from django.core.cache import cache
from django.db.models import Min

from .models import Wilaya

# Anything cheaper is a data error. Mirrored by MIN_DELIVERY_DA in
# frontend-nextjs/lib/checkout.js.
MIN_DELIVERY_DA = 350
CACHE_KEY = "shop:delivery_minimums"

logger = logging.getLogger(__name__)


def shipping_fee(wilaya, shipping_type):
    """What delivery to `wilaya` costs. Same rule as shippingPrice() in checkout.js."""
    price = getattr(wilaya, f"shipping_price_{shipping_type}_da")
    if price is not None and price >= MIN_DELIVERY_DA:
        return price
    return Decimal(450 if shipping_type == "desk" else 700)


def refresh_minimums():
    """Compute and store {"home": int, "desk": int}."""
    active = Wilaya.objects.filter(is_active=True)
    minimums = {}
    for kind in ("home", "desk"):
        field = f"shipping_price_{kind}_da"
        lowest = active.filter(**{f"{field}__gte": MIN_DELIVERY_DA}).aggregate(value=Min(field))["value"]
        minimums[kind] = int(lowest) if lowest is not None else MIN_DELIVERY_DA
    cache.set(CACHE_KEY, minimums, None)
    return minimums


def get_minimums():
    """The stored prices, or None if the worker hasn't computed them yet."""
    return cache.get(CACHE_KEY)


def queue_refresh():
    try:
        from .tasks import refresh_delivery_minimums_task

        refresh_delivery_minimums_task.delay()
    except Exception:
        logger.warning("Could not queue the delivery price refresh", exc_info=True)
