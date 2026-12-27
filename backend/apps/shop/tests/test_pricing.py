from decimal import Decimal

from django.contrib import admin
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.cart.models import Cart, CartItem
from apps.orders.models import Order, OrderItem
from apps.shop.models import Product, ProductColor, ProductSize, ProductVariantPrice
from apps.shop.pricing import resolve_price
from apps.shop.serializers import ProductDetailSerializer, ProductListSerializer


# Admin pages link static files; tests have no collectstatic manifest.
@override_settings(STORAGES={
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
})
class VariantPriceTests(TestCase):
    def setUp(self):
        self.product = Product.objects.create(name_ar="قميص", sku="V1", price=2900, stock_quantity=9)
        self.small = ProductSize.objects.create(product=self.product, name="S")
        self.large = ProductSize.objects.create(product=self.product, name="XL")
        self.red = ProductColor.objects.create(product=self.product, name_ar="أحمر")
        self.blue = ProductColor.objects.create(product=self.product, name_ar="أزرق")
        ProductVariantPrice.objects.create(product=self.product, size=self.large, price=3400)
        ProductVariantPrice.objects.create(product=self.product, color=self.red, price=3000)
        ProductVariantPrice.objects.create(product=self.product, size=self.large, color=self.red, price=3600)
        self.cart = Cart.objects.create()

    def add(self, **choice):
        return self.client.post(
            f"/api/cart/{self.cart.pk}/items/",
            {"product_id": self.product.pk, **choice},
            content_type="application/json",
        )

    def test_most_specific_row_wins(self):
        self.assertEqual(resolve_price(self.product, "S", "أزرق"), Decimal("2900"))
        self.assertEqual(resolve_price(self.product, "S", "أحمر"), Decimal("3000"))
        self.assertEqual(resolve_price(self.product, "XL", "أزرق"), Decimal("3400"))
        self.assertEqual(resolve_price(self.product, "XL", "أحمر"), Decimal("3600"))

    def test_cart_charges_the_chosen_variant(self):
        response = self.add(selected_size="XL", selected_color="أزرق")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(CartItem.objects.get().unit_price_da_snapshot, Decimal("3400"))

    def test_cart_rejects_missing_or_unknown_choice(self):
        for choice in ({}, {"selected_size": "XL"}, {"selected_size": "XXL", "selected_color": "أزرق"}):
            self.assertEqual(self.add(**choice).status_code, 400, choice)
        self.assertFalse(CartItem.objects.exists())

    def test_patch_cannot_change_the_variant(self):
        self.add(selected_size="S", selected_color="أزرق")
        item = CartItem.objects.get()
        self.client.patch(
            f"/api/cart/items/{item.pk}/",
            {"selected_size": "XL", "quantity": 2},
            content_type="application/json",
        )
        item.refresh_from_db()
        self.assertEqual((item.selected_size, item.quantity), ("S", 2))

    def test_api_exposes_variant_prices(self):
        detail = ProductDetailSerializer(self.product).data
        self.assertEqual(len(detail["variant_prices"]), 3)
        card = ProductListSerializer(self.product).data
        self.assertTrue(card["has_options"])
        self.assertTrue(card["has_price_range"])

    def test_staff_size_change_reprices_the_order(self):
        order = Order.objects.create(full_name="x", phone="0781612093", shipping_da=500)
        item = OrderItem.objects.create(
            order=order, product=self.product, quantity=1, unit_price_da_snapshot=2900,
            selected_size_snapshot="S", selected_color_snapshot="أزرق",
        )
        self.client.force_login(User.objects.create_superuser("admin", "a@example.com", "pw"))
        url = reverse("admin:orders_orderitem_change", args=[item.pk])
        self.client.post(url, {
            "selected_size_snapshot": "XL", "selected_color_snapshot": "أزرق", "quantity": 1,
        })
        item.refresh_from_db()
        order.refresh_from_db()
        self.assertEqual(item.unit_price_da_snapshot, Decimal("3400"))
        self.assertEqual(order.grand_total_da, Decimal("3900"))

    def test_product_admin_pages(self):
        self.client.force_login(User.objects.create_superuser("admin", "a@example.com", "pw"))
        for url in (
            reverse("admin:shop_product_add"),
            reverse("admin:shop_product_change", args=[self.product.pk]),
        ):
            self.assertContains(self.client.get(url), "variant_prices-TOTAL_FORMS")

        model_admin = admin.site._registry[Product]
        formset_class = model_admin.get_changelist_formset(None)
        form = formset_class.form({"price": "3200"}, instance=self.product)
        form.is_valid()
        self.assertIn("price", form.errors)  # higher than the 3000 variant

    def test_admin_rejects_a_row_below_the_base_price(self):
        from apps.shop.admin import ProductVariantPriceInline

        request = type("Request", (), {"user": User.objects.create_superuser("a2", "b@example.com", "pw")})()
        formset_class = ProductVariantPriceInline(Product, admin.site).get_formset(request, self.product)
        data = {
            "variant_prices-TOTAL_FORMS": "1",
            "variant_prices-INITIAL_FORMS": "0",
            "variant_prices-0-size": str(self.small.pk),
            "variant_prices-0-price": "100",
        }
        formset = formset_class(data, instance=self.product)
        self.assertFalse(formset.is_valid())
        self.assertIn("price", formset.errors[0])

    def test_admin_adds_no_empty_rows_and_ignores_untouched_color(self):
        from apps.shop.admin import ProductColorForm

        self.client.force_login(User.objects.create_superuser("admin", "a@example.com", "pw"))
        response = self.client.get(reverse("admin:shop_product_add"))
        for inline in response.context["inline_admin_formsets"]:
            self.assertEqual(inline.formset.total_form_count(), 0, inline.formset.prefix)

        untouched = ProductColorForm(
            data={"name_ar": "", "hex": "#000000", "order": "0"}, empty_permitted=True,
            use_required_attribute=False,
        )
        self.assertFalse(untouched.has_changed())
