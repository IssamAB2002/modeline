from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.cart.models import Cart, CartItem
from apps.orders.models import DraftOrder
from apps.shop.models import Product


@override_settings(
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
    STORAGES={
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    },
)
class DraftOrderTests(TestCase):
    def setUp(self):
        cache.clear()
        self.product = Product.objects.create(name_ar="قميص", price=Decimal("1000"))

    def save(self, **data):
        body = {
            "session_key": "browser-1",
            "phone": "0781612093",
            "items": [{"product_id": self.product.id, "quantity": 2}],
            **data,
        }
        return self.client.post("/api/orders/draft/", body, content_type="application/json")

    def order(self, session_key="browser-1", phone="0781612093"):
        cart = Cart.objects.create(session_key=session_key)
        CartItem.objects.create(
            cart=cart, product=self.product, quantity=1,
            unit_price_da_snapshot=self.product.price,
        )
        body = {
            "cart_id": cart.id, "full_name": "Test", "phone": phone,
            "shipping_type": "desk", "wilaya_id": None, "hub_id": None,
        }
        with patch("apps.orders.views.create_order_task.delay"), \
             patch("apps.orders.serializers.OrderCreateSerializer.validate", lambda s, d: d):
            response = self.client.post("/api/orders/", body, content_type="application/json")
        self.assertEqual(response.status_code, 202, response.content)

    def test_invalid_phone_saves_nothing(self):
        self.assertEqual(self.save(phone="0781").status_code, 400)
        self.assertFalse(DraftOrder.objects.exists())

    def test_one_draft_per_browser_priced_by_the_server(self):
        self.assertEqual(self.save().json()["value"], 2000)  # a new draft is a lead
        self.assertEqual(self.save(phone="+213 781 61 20 93", full_name="Test").status_code, 204)
        draft = DraftOrder.objects.get()
        self.assertEqual((draft.phone, draft.full_name), ("0781612093", "Test"))
        self.assertEqual(draft.subtotal_da, Decimal("2000"))
        self.assertEqual(draft.items.get().product, self.product)

    def test_draft_from_cart(self):
        cart = Cart.objects.create()
        CartItem.objects.create(cart=cart, product=self.product, quantity=3, unit_price_da_snapshot=Decimal("900"))
        self.save(cart_id=cart.id, items=[])
        self.assertEqual(DraftOrder.objects.get().subtotal_da, Decimal("2700"))

    def test_order_deletes_drafts_by_browser_and_phone(self):
        self.save()
        self.save(session_key="browser-2")
        self.save(session_key="browser-3", phone="0555000000")
        self.order()
        self.assertEqual(list(DraftOrder.objects.values_list("session_key", flat=True)), ["browser-3"])

    def test_late_save_after_order_is_ignored(self):
        self.order(phone="+213781612093")
        self.assertEqual(self.save().status_code, 204)
        self.assertFalse(DraftOrder.objects.exists())

    def test_admin_list_renders(self):
        self.save()
        self.client.force_login(User.objects.create_superuser("admin", "a@example.com", "pw"))
        response = self.client.get(reverse("admin:orders_draftorder_changelist"))
        self.assertContains(response, "قميص")
