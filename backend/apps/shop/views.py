import json
import re
from pathlib import Path

from django.conf import settings
from django.core.cache import cache
from django.db.models import Prefetch
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.template.loader import render_to_string
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.clickjacking import xframe_options_exempt
from rest_framework import generics
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

# (cached_mtime, cached_result) — invalidated when the manifest file changes on disk
_vite_assets_cache = (None, None)


def _get_vite_assets():
    """Return hashed JS/CSS entry filenames from the Vite build manifest.

    Falls back to parsing dist/index.html when the manifest doesn't exist
    (e.g. built without manifest:true or deployed before that option was added).
    Re-reads the manifest automatically after each frontend rebuild (mtime check).
    """
    global _vite_assets_cache
    manifest_path = getattr(settings, 'VITE_MANIFEST_PATH', '')
    result = {'js': '', 'css': ''}

    try:
        mtime = Path(manifest_path).stat().st_mtime
        if not settings.DEBUG and _vite_assets_cache[0] == mtime:
            return _vite_assets_cache[1]
    except OSError:
        mtime = None

    try:
        manifest = json.loads(Path(manifest_path).read_text(encoding='utf-8'))
        entry = manifest.get('src/main.jsx', {})
        js_file = entry.get('file', '')
        css_files = entry.get('css', [])
        result = {'js': js_file, 'css': css_files[0] if css_files else ''}
    except (OSError, json.JSONDecodeError, KeyError, TypeError, IndexError):
        pass

    # Fallback: parse dist/index.html for the hashed asset URLs.
    # The manifest lives at dist/.vite/manifest.json, so dist root is two levels up.
    if not result['js']:
        try:
            dist_root = Path(manifest_path).parent.parent
            html = (dist_root / 'index.html').read_text(encoding='utf-8')
            js_match = re.search(r'<script[^>]+src="(/assets/[^"]+\.js)"', html)
            css_match = re.search(r'<link[^>]+href="(/assets/[^"]+\.css)"', html)
            result = {
                'js': js_match.group(1).lstrip('/') if js_match else '',
                'css': css_match.group(1).lstrip('/') if css_match else '',
            }
        except (OSError, AttributeError):
            pass

    if not settings.DEBUG:
        _vite_assets_cache = (mtime, result)
    return result

from apps.home.models import FrontSettings

from .delivery import MIN_DELIVERY_DA, get_minimums, queue_refresh
from .models import Baladia, Category, Hub, Product, ProductImage, ProductReview, ProductVariantPrice, Wilaya
from .utils import API_CACHE_TTL, PDP_CACHE_TTL, get_responsive_sources, list_cache_key, pdp_cache_key


class CachedListMixin:
    """Caches a `ListAPIView.list()` response's serialized data, keyed to a
    version counter (see `utils.list_cache_key`) rather than the exact query
    string so every `?category=...` combination can be invalidated at once.
    """

    cache_name = None

    def list(self, request, *args, **kwargs):
        key = list_cache_key(self.cache_name, request)
        data = cache.get(key)
        if data is not None:
            return Response(data)
        response = super().list(request, *args, **kwargs)
        cache.set(key, response.data, API_CACHE_TTL)
        return response


class CachedRetrieveMixin:
    """Caches a `RetrieveAPIView.retrieve()` response's serialized data by
    the object's lookup value (one key per object — see
    `utils.product_detail_api_cache_key`).
    """

    cache_name = None

    def retrieve(self, request, *args, **kwargs):
        lookup_value = kwargs[self.lookup_url_kwarg or self.lookup_field]
        key = f"api:{self.cache_name}:detail:{lookup_value}"
        data = cache.get(key)
        if data is not None:
            return Response(data)
        response = super().retrieve(request, *args, **kwargs)
        cache.set(key, response.data, API_CACHE_TTL)
        return response
from .serializers import (
    BaladiaSerializer,
    CategorySerializer,
    HubSerializer,
    ProductDetailSerializer,
    ProductListSerializer,
    ProductReviewSerializer,
    WilayaSerializer,
)


class ProductPagePagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = "page_size"
    max_page_size = 48


class CategoryListView(CachedListMixin, ListAPIView):
    """GET /api/shop/categories/ — list all active categories."""

    cache_name = "categories"
    serializer_class = CategorySerializer
    queryset = Category.objects.filter(is_active=True)


class ProductListView(CachedListMixin, ListAPIView):
    """GET /api/shop/products/ — list active products with optional filters.

    Query params:
      ?category=<slug>   — filter by category
      ?featured=true     — only featured products
      ?page=N            — paginated results (12 per page)
      ?page_size=N       — override page size (max 48)
    """

    cache_name = "products"
    serializer_class = ProductListSerializer
    pagination_class = ProductPagePagination

    def get_queryset(self):
        qs = (
            Product.objects.filter(is_active=True)
            .select_related("category")
            .prefetch_related("sizes", "colors", "variant_prices")
        )
        category_slug = self.request.query_params.get("category")
        if category_slug:
            qs = qs.filter(category__slug=category_slug)
        if self.request.query_params.get("featured", "").lower() == "true":
            qs = qs.filter(is_featured=True)
        if self.request.query_params.get("is_new", "").lower() == "true":
            qs = qs.filter(is_new=True)
        return qs

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        response['Cache-Control'] = 'public, max-age=300'
        return response


class ProductDetailView(CachedRetrieveMixin, RetrieveAPIView):
    """GET /api/shop/products/<id>/ — single product with full detail."""

    cache_name = "products"
    serializer_class = ProductDetailSerializer
    queryset = Product.objects.filter(is_active=True).select_related("category").prefetch_related(
        Prefetch("images", queryset=ProductImage.objects.select_related("color")),
        "colors",
        "sizes",
        Prefetch("variant_prices", queryset=ProductVariantPrice.objects.select_related("size", "color")),
    )

    def retrieve(self, request, *args, **kwargs):
        response = super().retrieve(request, *args, **kwargs)
        response['Cache-Control'] = 'public, max-age=300'
        return response


class DeliveryMinimumsView(APIView):
    """GET /api/shop/delivery-minimums/ — lowest home and desk delivery price."""

    def get(self, request):
        minimums = get_minimums()
        if minimums is None:
            # Nothing stored yet (first run, cache cleared): ask the worker,
            # at most once a minute, and answer with the default meanwhile.
            if cache.add("shop:delivery_minimums:queued", True, 60):
                queue_refresh()
            minimums = {"home": MIN_DELIVERY_DA, "desk": MIN_DELIVERY_DA}
        return Response(minimums)


class WilayaListView(CachedListMixin, ListAPIView):
    """GET /api/shop/wilayas/ — list all active wilayas with shipping prices."""

    cache_name = "wilayas"
    serializer_class = WilayaSerializer
    queryset = Wilaya.objects.filter(is_active=True)


class BaladiaListView(CachedListMixin, ListAPIView):
    """GET /api/shop/baladias/?wilaya_id=<id> — list baladias, optionally filtered by wilaya."""

    cache_name = "baladias"
    serializer_class = BaladiaSerializer

    def get_queryset(self):
        qs = Baladia.objects.filter(is_active=True)
        wilaya_id = self.request.query_params.get("wilaya_id")
        if wilaya_id:
            qs = qs.filter(wilaya_id=wilaya_id)
        return qs


class HubListView(CachedListMixin, ListAPIView):
    """GET /api/shop/hubs/?wilaya_id=<id> — list pickup-point hubs, optionally filtered by wilaya."""

    cache_name = "hubs"
    serializer_class = HubSerializer

    def get_queryset(self):
        qs = Hub.objects.filter(is_pickup_point=True, is_visible=True, is_active=True)
        wilaya_id = self.request.query_params.get("wilaya_id")
        if wilaya_id:
            qs = qs.filter(wilaya_id=wilaya_id)
        return qs


class ProductReviewListCreateView(generics.ListCreateAPIView):
    """GET  /api/shop/products/<pk>/reviews/ — approved reviews for a product.
    POST /api/shop/products/<pk>/reviews/ — submit a new review (pending approval).
    """

    serializer_class = ProductReviewSerializer

    def get_queryset(self):
        return ProductReview.objects.filter(
            product_id=self.kwargs["product_pk"],
            is_approved=True,
        )

    def perform_create(self, serializer):
        product = get_object_or_404(Product, pk=self.kwargs["product_pk"])
        serializer.save(product=product, is_approved=False)


class OGProductView(View):
    """Serves /shop/og/<pk>/ — React SSR shell (kept for backward compatibility).

    Every response includes correct OG/Twitter meta tags and server-rendered product
    content, plus the React bundle which mounts and takes over for interactive use.
    """

    def get(self, request, pk):
        product = get_object_or_404(Product, pk=pk, is_active=True)

        frontend_url = getattr(settings, "FRONTEND_URL", "").rstrip("/")
        canonical_url = f"{frontend_url}/product/{product.pk}"

        if product.image:
            og_image = request.build_absolute_uri(product.image.url)
        elif product.image_url:
            og_image = product.image_url
        else:
            og_image = ""

        serializer = ProductDetailSerializer(product, context={"request": request})
        assets = _get_vite_assets()

        html = render_to_string("shop/og_product.html", {
            "product": product,
            "og_image": og_image,
            "og_url": canonical_url,
            "product_data": serializer.data,
            "js_file": assets["js"],
            "css_file": assets["css"],
        })
        response = HttpResponse(html, content_type="text/html; charset=utf-8")
        response['Cache-Control'] = 'public, max-age=300'
        return response


@method_decorator(xframe_options_exempt, name="get")
class ProductSSRView(View):
    """Serves /product/<pk>/ for the static frontend.

    Renders product_ssr.html with full OG meta tags and embedded JSON data
    (__pdp_data__) so product.js can hydrate without an extra API call.
    CSS/JS are served by Caddy from static-frontend/; in local dev Django
    can serve them if static-frontend/ is added to STATICFILES_DIRS.

    Framing is exempted from the site-wide X-Frame-Options: DENY (and
    replaced below with a CSP frame-ancestors allowlist) because Meta's
    Events Manager "Set up Events" tool loads this page in an iframe to
    let you tag Pixel events visually — with DENY in place it can't
    render the page at all and reports zero events.
    """

    def get(self, request, pk):
        cache_key = pdp_cache_key(pk)
        html = cache.get(cache_key)

        if html is None:
            product = get_object_or_404(Product, pk=pk, is_active=True)

            frontend_url = getattr(settings, "FRONTEND_URL", "").rstrip("/")
            canonical_url = f"{frontend_url}/product/{product.pk}"

            if product.image:
                og_image = request.build_absolute_uri(product.image.url)
            elif product.image_url:
                og_image = product.image_url
            else:
                og_image = ""

            if product.video:
                og_video = request.build_absolute_uri(product.video.url)
            else:
                og_video = product.video_url

            if product.video_thumbnail:
                og_video_thumbnail = request.build_absolute_uri(product.video_thumbnail.url)
            else:
                og_video_thumbnail = product.video_thumbnail_url

            og_image_sources = get_responsive_sources(product.image) if product.image else None

            serializer = ProductDetailSerializer(product, context={"request": request})

            is_gadget = bool(product.category and product.category.is_gadget)
            template_name = "shop/product_gadget_ssr.html" if is_gadget else "shop/product_ssr.html"

            context = {
                "product": product,
                "og_image": og_image,
                "og_image_webp_srcset": og_image_sources["webp_srcset"] if og_image_sources else "",
                "og_image_fallback_srcset": og_image_sources["fallback_srcset"] if og_image_sources else "",
                "og_video": og_video,
                "og_video_thumbnail": og_video_thumbnail,
                "og_url": canonical_url,
                "product_data": serializer.data,
            }
            if is_gadget:
                context["gadget_header_title"] = FrontSettings.load().gadget_header_title_ar

            html = render_to_string(template_name, context)
            cache.set(cache_key, html, PDP_CACHE_TTL)

        response = HttpResponse(html, content_type="text/html; charset=utf-8")
        response['Cache-Control'] = 'public, max-age=60'
        response['Content-Security-Policy'] = (
            "frame-ancestors 'self' https://www.facebook.com https://business.facebook.com"
        )
        return response
