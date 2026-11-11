from django.core.cache import cache
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from .models import Baladia, Category, Hub, Product, ProductColor, ProductImage, Wilaya
from .utils import bump_cache_version, pdp_cache_key, product_detail_api_cache_key


def _invalidate_product(product_id):
    cache.delete(pdp_cache_key(product_id))
    cache.delete(product_detail_api_cache_key(product_id))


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


@receiver(post_save, sender=Baladia)
@receiver(post_delete, sender=Baladia)
def invalidate_baladia_cache(sender, instance, **kwargs):
    bump_cache_version("baladias")


@receiver(post_save, sender=Hub)
@receiver(post_delete, sender=Hub)
def invalidate_hub_cache(sender, instance, **kwargs):
    bump_cache_version("hubs")
