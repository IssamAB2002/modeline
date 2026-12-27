import re
from decimal import Decimal

from rest_framework import serializers

from .drafts import normalize_phone
from .models import Order, OrderItem

# Algerian mobile numbers: 05/06/07 + 8 digits, with the leading 0 optionally
# replaced by the country code (213 or +213). Covers the 3 forms customers
# type: 0781612093 / 213781612093 / +213781612093.
ALGERIA_PHONE_RE = re.compile(r"^(?:\+?213|0)[567]\d{8}$")


def validate_algerian_phone(value):
    cleaned = re.sub(r"[\s-]", "", value or "")
    if not ALGERIA_PHONE_RE.match(cleaned):
        raise serializers.ValidationError("يُرجى إدخال رقم هاتف صحيح (مثال: 0781612093).")
    return value


class OrderItemSerializer(serializers.ModelSerializer):
    line_total = serializers.DecimalField(
        max_digits=12, decimal_places=2, read_only=True
    )

    class Meta:
        model = OrderItem
        fields = "__all__"
        read_only_fields = (
            "order",
            "unit_price_da_snapshot",
            "sku_snapshot",
            "product_name_snapshot_ar",
            "selected_size_snapshot",
            "selected_color_snapshot",
            "line_total",
        )


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = "__all__"
        read_only_fields = (
            "order_number",
            "status",
            "subtotal_da",
            "shipping_da",
            "grand_total_da",
            "created_at",
            "updated_at",
            "items",
        )


class OrderCreateSerializer(serializers.Serializer):
    """Validates the payload for creating an order from an active cart."""
    cart_id = serializers.IntegerField()
    shipping_da = serializers.DecimalField(
        max_digits=12, decimal_places=2, required=False, default=Decimal("0.00")
    )
    shipping_type = serializers.ChoiceField(
        choices=Order.ShippingType.choices, default=Order.ShippingType.HOME
    )
    full_name = serializers.CharField(max_length=200)
    phone = serializers.CharField(max_length=30, validators=[validate_algerian_phone])
    city = serializers.CharField(max_length=100, allow_blank=True, required=False, default="")
    baladia = serializers.CharField(max_length=100, allow_blank=True, required=False, default="")
    address_line = serializers.CharField(max_length=400, allow_blank=True, required=False, default="")
    notes = serializers.CharField(allow_blank=True, required=False, default="")
    wilaya_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    baladia_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    hub_id = serializers.IntegerField(required=False, allow_null=True, default=None)

    def validate(self, data):
        if data.get("shipping_type") == Order.ShippingType.HOME:
            if not data.get("city", "").strip():
                raise serializers.ValidationError({"city": "الولاية مطلوبة لتوصيل البيت."})
            if not data.get("baladia", "").strip():
                raise serializers.ValidationError({"baladia": "البلدية مطلوبة لتوصيل البيت."})
            if not data.get("wilaya_id"):
                raise serializers.ValidationError({"wilaya_id": "الولاية مطلوبة لتوصيل البيت."})
            if not data.get("baladia_id"):
                raise serializers.ValidationError({"baladia_id": "البلدية مطلوبة لتوصيل البيت."})
        else:
            if not data.get("wilaya_id"):
                raise serializers.ValidationError({"wilaya_id": "الولاية مطلوبة لمكتب التوصيل."})
            if not data.get("hub_id"):
                raise serializers.ValidationError({"hub_id": "المكتب مطلوب لمكتب التوصيل."})
        return data


class DraftItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=999)
    size = serializers.CharField(max_length=50, allow_blank=True, required=False, default="")
    color = serializers.CharField(max_length=80, allow_blank=True, required=False, default="")


class DraftOrderSerializer(serializers.Serializer):
    """A half-filled checkout. Only a valid phone is required."""
    session_key = serializers.CharField(max_length=40)
    phone = serializers.CharField(max_length=30, validators=[validate_algerian_phone])
    full_name = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")
    shipping_type = serializers.ChoiceField(
        choices=Order.ShippingType.choices, default=Order.ShippingType.HOME
    )
    address_line = serializers.CharField(max_length=400, allow_blank=True, required=False, default="")
    wilaya_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    baladia_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    hub_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    # The product page sends the choice on screen; the cart page sends its cart.
    cart_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    items = DraftItemSerializer(many=True, required=False, max_length=20)

    def validate_phone(self, value):
        return normalize_phone(value)
