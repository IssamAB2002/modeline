from rest_framework import serializers

from .models import (
    Baladia, Category, Hub, Product, ProductColor, ProductImage, ProductReview, ProductSize,
    ProductVariantPrice, Wilaya,
)
from .utils import get_responsive_sources, get_webp_url, share_image_name


def _absolutize_srcset(request, srcset):
    """`get_responsive_sources()` returns storage-relative URLs inside the
    srcset string (e.g. "/media/x-320w.webp 320w, ..."); make each entry
    absolute the same way the sibling url_/webp_url fields already are.
    """
    if not srcset or not request:
        return srcset or None
    entries = []
    for entry in srcset.split(", "):
        url, width = entry.rsplit(" ", 1)
        entries.append(f"{request.build_absolute_uri(url)} {width}")
    return ", ".join(entries)


class CategorySerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()
    image_webp_url = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = ("id", "name_ar", "slug", "image_url", "image_webp_url", "is_featured", "is_gadget")

    def get_image_url(self, obj):
        request = self.context.get("request")
        if obj.image and request:
            return request.build_absolute_uri(obj.image.url)
        if obj.image:
            return obj.image.url
        return None

    def get_image_webp_url(self, obj):
        webp_url = get_webp_url(obj.image) if obj.image else None
        if not webp_url:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(webp_url) if request else webp_url


class ProductImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    webp_url = serializers.SerializerMethodField()
    webp_srcset = serializers.SerializerMethodField()
    fallback_srcset = serializers.SerializerMethodField()

    class Meta:
        model = ProductImage
        fields = ("url", "webp_url", "webp_srcset", "fallback_srcset", "alt_text", "order", "color")

    def get_url(self, obj):
        request = self.context.get("request")
        if obj.image:
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return None

    def get_webp_url(self, obj):
        webp_url = get_webp_url(obj.image) if obj.image else None
        if not webp_url:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(webp_url) if request else webp_url

    def get_webp_srcset(self, obj):
        sources = get_responsive_sources(obj.image) if obj.image else None
        if not sources or not sources["webp_srcset"]:
            return None
        return _absolutize_srcset(self.context.get("request"), sources["webp_srcset"])

    def get_fallback_srcset(self, obj):
        sources = get_responsive_sources(obj.image) if obj.image else None
        if not sources or not sources["fallback_srcset"]:
            return None
        return _absolutize_srcset(self.context.get("request"), sources["fallback_srcset"])


class ProductSizeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductSize
        fields = ("name", "order")


class ProductColorSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductColor
        fields = ("id", "name_ar", "hex", "order")


class ProductVariantPriceSerializer(serializers.ModelSerializer):
    size = serializers.CharField(source="size.name", default=None)
    color = serializers.CharField(source="color.name_ar", default=None)

    class Meta:
        model = ProductVariantPrice
        fields = ("size", "color", "price", "old_price")


class ProductListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for shop listing cards."""

    has_options = serializers.SerializerMethodField()
    has_price_range = serializers.SerializerMethodField()

    is_on_sale = serializers.BooleanField(read_only=True)
    image_url = serializers.SerializerMethodField()
    image_webp_url = serializers.SerializerMethodField()
    image_webp_srcset = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = (
            "id",
            "name_ar",
            "slug",
            "sku",
            "origin",
            "short_description_ar",
            "price",
            "old_price",
            "image_url",
            "image_webp_url",
            "image_webp_srcset",
            "badge",
            "rating",
            "review_count",
            "availability",
            "is_on_sale",
            "is_new",
            "is_limited",
            "is_featured",
            "has_options",
            "has_price_range",
        )

    def get_has_options(self, obj):
        """The shopper must pick a size/colour, so no one-tap add to cart."""
        return bool(obj.sizes.all() or obj.colors.all())

    def get_has_price_range(self, obj):
        return any(row.price != obj.price for row in obj.variant_prices.all())

    def get_image_url(self, obj):
        request = self.context.get("request")
        if obj.image:
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return obj.image_url or None

    def get_image_webp_url(self, obj):
        webp_url = get_webp_url(obj.image) if obj.image else None
        if not webp_url:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(webp_url) if request else webp_url

    def get_image_webp_srcset(self, obj):
        sources = get_responsive_sources(obj.image) if obj.image else None
        if not sources or not sources["webp_srcset"]:
            return None
        return _absolutize_srcset(self.context.get("request"), sources["webp_srcset"])


class ProductDetailSerializer(serializers.ModelSerializer):
    """Full serializer for the product detail page."""

    is_on_sale = serializers.BooleanField(read_only=True)
    discount_percent = serializers.IntegerField(read_only=True)
    in_stock = serializers.BooleanField(read_only=True)
    category = CategorySerializer(read_only=True)
    images = ProductImageSerializer(many=True, read_only=True)
    sizes = ProductSizeSerializer(many=True, read_only=True)
    colors = ProductColorSerializer(many=True, read_only=True)
    variant_prices = ProductVariantPriceSerializer(many=True, read_only=True)
    image_url = serializers.SerializerMethodField()
    image_webp_url = serializers.SerializerMethodField()
    image_webp_srcset = serializers.SerializerMethodField()
    image_fallback_srcset = serializers.SerializerMethodField()
    share_image_url = serializers.SerializerMethodField()
    video_url = serializers.SerializerMethodField()
    video_thumbnail_url = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = (
            "id",
            "name_ar",
            "slug",
            "sku",
            "category",
            "origin",
            "material",
            "care_instructions",
            "details",
            "sizes",
            "colors",
            "variant_prices",
            "short_description_ar",
            "description_ar",
            "price",
            "old_price",
            "image_url",
            "image_webp_url",
            "image_webp_srcset",
            "image_fallback_srcset",
            "share_image_url",
            "images",
            "video_url",
            "video_thumbnail_url",
            "badge",
            "rating",
            "review_count",
            "availability",
            "stock_quantity",
            "is_on_sale",
            "discount_percent",
            "in_stock",
            "is_new",
            "is_limited",
            "is_featured",
        )

    def get_image_url(self, obj):
        request = self.context.get("request")
        if obj.image:
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return obj.image_url or None

    def get_image_webp_url(self, obj):
        webp_url = get_webp_url(obj.image) if obj.image else None
        if not webp_url:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(webp_url) if request else webp_url

    def get_image_webp_srcset(self, obj):
        sources = get_responsive_sources(obj.image) if obj.image else None
        if not sources or not sources["webp_srcset"]:
            return None
        return _absolutize_srcset(self.context.get("request"), sources["webp_srcset"])

    def get_image_fallback_srcset(self, obj):
        sources = get_responsive_sources(obj.image) if obj.image else None
        if not sources or not sources["fallback_srcset"]:
            return None
        return _absolutize_srcset(self.context.get("request"), sources["fallback_srcset"])

    def get_share_image_url(self, obj):
        """Square link-preview JPEG, or None until it has been generated."""
        if not obj.image:
            return None
        name = share_image_name(obj.image.name)
        if not obj.image.storage.exists(name):
            return None
        url = obj.image.storage.url(name)
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url

    def get_video_url(self, obj):
        request = self.context.get("request")
        if obj.video:
            if request:
                return request.build_absolute_uri(obj.video.url)
            return obj.video.url
        return obj.video_url or None

    def get_video_thumbnail_url(self, obj):
        request = self.context.get("request")
        if obj.video_thumbnail:
            if request:
                return request.build_absolute_uri(obj.video_thumbnail.url)
            return obj.video_thumbnail.url
        return obj.video_thumbnail_url or None


class WilayaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Wilaya
        fields = (
            "id",
            "code",
            "name_ar",
            "name_fr",
            "shipping_price_da",        # legacy fallback
            "shipping_price_home_da",   # live ZR home-delivery price
            "shipping_price_desk_da",   # live ZR desk/pickup-point price
        )


class BaladiaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Baladia
        fields = ("id", "wilaya_id", "name_ar", "name_fr")


class HubSerializer(serializers.ModelSerializer):
    class Meta:
        model = Hub
        fields = ("id", "name", "street", "district", "postal_code", "phone", "lat", "lng", "wilaya_id")


class ProductReviewSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductReview
        fields = ("id", "reviewer_name", "rating", "body", "created_at")
        read_only_fields = ("id", "created_at")
