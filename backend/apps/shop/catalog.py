"""Product feed for the Meta catalog, read by Commerce Manager on a schedule.

GET /api/shop/catalog.csv. One item per product, with the same id the Pixel
sends as `content_ids`. Gadget categories are left out.
"""

import csv
import io
import os

from django.conf import settings
from django.core.cache import cache
from django.db.models import Prefetch
from django.http import HttpResponse
from django.views.decorators.http import require_GET

from .models import Product, ProductImage, ProductVariantPrice
from .pricing import from_price
from .utils import share_image_name

BRAND = "Modeline"
CACHE_KEY = "feed:meta_catalog"
CACHE_TTL = 60 * 60
MAX_EXTRA_IMAGES = 10

FIELDS = (
    "id", "title", "description", "availability", "condition", "price",
    "sale_price", "link", "image_link", "additional_image_link", "brand",
)


def _products():
    return (
        Product.objects.filter(is_active=True)
        .exclude(availability=Product.Availability.DISCONTINUED)
        .exclude(category__is_gadget=True)
        .prefetch_related(
            "sizes",
            "colors",
            Prefetch("variant_prices", queryset=ProductVariantPrice.objects.select_related("size", "color")),
            Prefetch("images", queryset=ProductImage.objects.filter(is_active=True)),
        )
        .order_by("id")
    )


def _file_url(field_file):
    """URL of an uploaded image in a format Meta accepts (JPEG or PNG), or ""."""
    if not field_file:
        return ""
    name = field_file.name
    if os.path.splitext(name)[1].lower() not in (".jpg", ".jpeg", ".png"):
        name = share_image_name(name)
        if not field_file.storage.exists(name):
            return ""
    return field_file.storage.url(name)


def _money(value):
    return f"{value:.2f} DZD"


def _row(product, absolute_url):
    """The feed row for one product, or None when it has no usable image."""
    image = _file_url(product.image) or product.image_url
    extra = [url for url in (_file_url(item.image) for item in product.images.all()) if url]
    if not image:
        if not extra:
            return None
        image, extra = extra[0], extra[1:]

    price, old_price = from_price(product)
    on_sale = bool(old_price and old_price > price)
    name = product.name_ar.strip()
    return {
        "id": product.id,
        "title": name[:200],
        "description": (product.short_description_ar.strip() or product.description_ar.strip() or name)[:9999],
        # Always in stock, whatever the product's stock says (the shop's choice).
        "availability": "in stock",
        "condition": "new",
        "price": _money(old_price if on_sale else price),
        "sale_price": _money(price) if on_sale else "",
        "link": f"{settings.SITE_URL.rstrip('/')}/product/{product.id}",
        "image_link": absolute_url(image),
        "additional_image_link": ",".join(absolute_url(url) for url in extra[:MAX_EXTRA_IMAGES]),
        "brand": BRAND,
    }


def _build(absolute_url):
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, FIELDS)
    writer.writeheader()
    for product in _products():
        row = _row(product, absolute_url)
        if row:
            writer.writerow(row)
    return buffer.getvalue()


@require_GET
def meta_catalog_feed(request):
    feed = cache.get(CACHE_KEY)
    if feed is None:
        # Leaves already-absolute media URLs (production) as they are.
        feed = _build(request.build_absolute_uri)
        cache.set(CACHE_KEY, feed, CACHE_TTL)
    return HttpResponse(feed, content_type="text/csv; charset=utf-8")
