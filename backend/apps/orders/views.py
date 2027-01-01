from django.core.cache import cache
from django.utils import timezone
from rest_framework import status
from rest_framework.generics import RetrieveAPIView
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.cart.models import Cart
from apps.shop.models import Baladia, Hub, Wilaya

from .drafts import clear_drafts, save_draft
from .meta_capi import remember_context
from .models import THANKS_MESSAGE_CACHE_KEY, Order, ThanksMessage, generate_order_number
from .tasks import create_order_task
from .serializers import DraftOrderSerializer, OrderCreateSerializer, OrderSerializer

THANKS_MESSAGE_CACHE_TTL = 60 * 60 * 6


def _client_ip(request):
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR", "")
    return (forwarded_for.split(",")[0].strip() if forwarded_for
            else request.META.get("REMOTE_ADDR", ""))


class OrderCreateView(APIView):
    """
    POST /api/orders/
    Validates against an active cart and replies immediately with an order
    number generated on the spot — the actual Order/OrderItem rows are
    written by a Celery task (`create_order_task`) off the request path, so
    a slow/overloaded DB can't stall checkout. See REDIS_CACHING_PLAN.md
    Phase 5.
    """

    def post(self, request):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            cart = Cart.objects.prefetch_related("items__product").get(
                pk=data["cart_id"], status=Cart.Status.ACTIVE
            )
        except Cart.DoesNotExist:
            return Response(
                {"detail": "Active cart not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        cart_items = list(cart.items.all())
        if not cart_items:
            return Response(
                {"detail": "Cart is empty."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        wilaya_ref = baladia_ref = hub_ref = None
        if data.get("wilaya_id"):
            try:
                wilaya_ref = Wilaya.objects.get(pk=data["wilaya_id"])
            except Wilaya.DoesNotExist:
                return Response({"detail": "الولاية غير موجودة."}, status=status.HTTP_404_NOT_FOUND)
        if data.get("baladia_id"):
            try:
                baladia_ref = Baladia.objects.get(pk=data["baladia_id"])
            except Baladia.DoesNotExist:
                return Response({"detail": "البلدية غير موجودة."}, status=status.HTTP_404_NOT_FOUND)
        if data.get("hub_id"):
            try:
                hub_ref = Hub.objects.get(pk=data["hub_id"])
            except Hub.DoesNotExist:
                return Response({"detail": "المكتب غير موجود."}, status=status.HTTP_404_NOT_FOUND)

        subtotal = sum(item.line_total for item in cart_items)
        shipping = data.get("shipping_da", 0)
        grand_total = subtotal + shipping
        shipping_type = data.get("shipping_type", Order.ShippingType.HOME)
        order_number = generate_order_number()

        order_fields = {
            "subtotal_da": str(subtotal),
            "shipping_da": str(shipping),
            "grand_total_da": str(grand_total),
            "shipping_type": shipping_type,
            "full_name": data["full_name"],
            "phone": data["phone"],
            "city": data.get("city", ""),
            "baladia": data.get("baladia", ""),
            "address_line": data.get("address_line", ""),
            "notes": data.get("notes", ""),
            "wilaya_ref_id": wilaya_ref.id if wilaya_ref else None,
            "baladia_ref_id": baladia_ref.id if baladia_ref else None,
            "hub_ref_id": hub_ref.id if hub_ref else None,
        }
        items = [
            {
                "product_id": item.product_id,
                "quantity": item.quantity,
                "unit_price_da_snapshot": str(item.unit_price_da_snapshot),
                "sku_snapshot": item.sku_snapshot,
                "product_name_snapshot_ar": item.product_name_snapshot_ar,
                "selected_size_snapshot": item.selected_size or "",
                "selected_color_snapshot": item.selected_color or "",
            }
            for item in cart_items
        ]

        client_ip = _client_ip(request)
        remember_context(
            order_number,
            page_url=request.META.get("HTTP_REFERER", ""),
            visitor_id=request.COOKIES.get("ml_vid", ""),
        )

        create_order_task.delay(
            cart.id, order_number, order_fields, items,
            client_ip,
            request.META.get("HTTP_USER_AGENT", ""),
            request.COOKIES.get("_fbp"),
            request.COOKIES.get("_fbc"),
        )
        clear_drafts(cart.session_key, data["phone"])

        return Response(
            {
                "order_number": order_number,
                "status": Order.Status.PENDING,
                "subtotal_da": subtotal,
                "shipping_da": shipping,
                "grand_total_da": grand_total,
                "shipping_type": shipping_type,
                "full_name": data["full_name"],
                "phone": data["phone"],
                "city": data.get("city", ""),
                "baladia": data.get("baladia", ""),
                "address_line": data.get("address_line", ""),
                "notes": data.get("notes", ""),
                "created_at": timezone.now(),
            },
            status=status.HTTP_202_ACCEPTED,
        )


class DraftOrderThrottle(AnonRateThrottle):
    scope = "draft_order"
    rate = "30/min"


class DraftOrderView(APIView):
    """POST /api/orders/draft/ → remember a half-filled checkout.

    Returns the Lead event details when the draft is new, else nothing.
    """

    throttle_classes = [DraftOrderThrottle]

    def post(self, request):
        serializer = DraftOrderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        lead = save_draft(serializer.validated_data, {
            "client_ip": _client_ip(request)[:45],
            "user_agent": request.META.get("HTTP_USER_AGENT", ""),
            "fbp": request.COOKIES.get("_fbp", "")[:255],
            "fbc": request.COOKIES.get("_fbc", "")[:500],
        }, page_url=request.META.get("HTTP_REFERER", ""))
        return Response(lead) if lead else Response(status=status.HTTP_204_NO_CONTENT)


class OrderDetailView(RetrieveAPIView):
    """GET /api/orders/<order_number>/ → return order with all items."""

    serializer_class = OrderSerializer
    queryset = Order.objects.prefetch_related("items__product")
    lookup_field = "order_number"


class ThanksMessageView(APIView):
    """GET /api/orders/thanks-message/ → return the active thanks message body."""

    def get(self, request):
        body = cache.get(THANKS_MESSAGE_CACHE_KEY)
        if body is None:
            msg = ThanksMessage.objects.filter(is_active=True).first()
            body = msg.body if msg else ""
            cache.set(THANKS_MESSAGE_CACHE_KEY, body, THANKS_MESSAGE_CACHE_TTL)
        return Response({"body": body})
