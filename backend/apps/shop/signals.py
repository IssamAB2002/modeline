import logging
import threading

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from .delivery import queue_refresh
from .models import Baladia, Category, Hub, Product, ProductColor, ProductImage, ProductVariantPrice, Wilaya
from .utils import bump_cache_version, pdp_cache_key, product_detail_api_cache_key

logger = logging.getLogger(__name__)

# Product ids changed in the current thread's transaction and not yet handed to
# the Next.js refresh. One admin save fires a signal for the product and for
# every inline image/colour; collecting them here sends one refresh per save.
_pending = threading.local()


def _delete_product_keys(product_id):
    cache.delete(pdp_cache_key(product_id))
    cache.delete(product_detail_api_cache_key(product_id))


def _flush_pending_refresh():
    product_ids = getattr(_pending, "product_ids", None)
    if not product_ids:
        return  # an earlier callback of this same commit already sent it
    _pending.product_ids = set()

    # Clear Django's own cache again now that the new rows are committed: a
    # request that ran mid-transaction could have cached the old rows after the
    # in-transaction delete, and Next.js is about to refetch from this cache.
    for product_id in product_ids:
        _delete_product_keys(product_id)
    bump_cache_version("products")

    if not (settings.NEXTJS_REVALIDATE_URL and settings.NEXTJS_REVALIDATE_SECRET):
        return
    # "products" is on every product fetch in Next.js (detail and the related
    # lists), so it also refreshes pages that show this product as related.
    try:
        from .tasks import revalidate_frontend_task

        revalidate_frontend_task.delay(["products"])
    except Exception:
        # Broker down: pages still refresh by themselves within a minute.
        logger.warning("Could not queue Next.js revalidation", exc_info=True)


def _invalidate_product(product_id):
    _delete_product_keys(product_id)

    if not hasattr(_pending, "product_ids"):
        _pending.product_ids = set()
    _pending.product_ids.add(product_id)
    # One callback per signal; only the first does anything (see the early
    # return above). After a rollback the ids stay pending and go out with the
    # next commit, which at worst refreshes a page that did not change.
    transaction.on_commit(_flush_pending_refresh)


@receiver(post_save, sender=Product)
@receiver(post_delete, sender=Product)
def invalidate_product_cache(sender, instance, **kwargs):
    _invalidate_product(instance.pk)
    bump_cache_version("products")


@receiver(post_save, sender=ProductImage)
@receiver(post_delete, sender=ProductImage)
def invalidate_product_cache_on_image_change(sender, instance, **kwargs):
    if instance.product_id:
        _invalidate_product(instance.product_id)


@receiver(post_save, sender=ProductColor)
@receiver(post_delete, sender=ProductColor)
def invalidate_product_cache_on_color_change(sender, instance, **kwargs):
    if instance.product_id:
        _invalidate_product(instance.product_id)


@receiver(post_save, sender=ProductVariantPrice)
@receiver(post_delete, sender=ProductVariantPrice)
def invalidate_product_cache_on_variant_price_change(sender, instance, **kwargs):
    if instance.product_id:
        _invalidate_product(instance.product_id)


@receiver(post_save, sender=Category)
@receiver(post_delete, sender=Category)
def invalidate_product_cache_on_category_change(sender, instance, **kwargs):
    # is_gadget decides which SSR template a product uses, and the category
    # is embedded in the product detail API response, so any category change
    # can make every one of its products' cached PDP HTML / API detail stale.
    product_ids = Product.objects.filter(category_id=instance.pk).values_list("pk", flat=True)
    for product_id in product_ids:
        _invalidate_product(product_id)
    bump_cache_version("categories")


@receiver(post_save, sender=Wilaya)
@receiver(post_delete, sender=Wilaya)
def invalidate_wilaya_cache(sender, instance, **kwargs):
    bump_cache_version("wilayas")
    transaction.on_commit(queue_refresh)


@receiver(post_save, sender=Baladia)
@receiver(post_delete, sender=Baladia)
def invalidate_baladia_cache(sender, instance, **kwargs):
    bump_cache_version("baladias")


@receiver(post_save, sender=Hub)
@receiver(post_delete, sender=Hub)
def invalidate_hub_cache(sender, instance, **kwargs):
    bump_cache_version("hubs")
