from decimal import Decimal

from django import forms
from django.contrib import admin
from django.http import HttpResponseRedirect
from django.urls import reverse
from django.utils.html import format_html, format_html_join

from apps.shop.models import Baladia, Hub, ProductColor, ProductSize
from apps.shop.pricing import resolve_price

from .drafts import DraftIncomplete, convert_to_order, delivery_fee, reprice
from .models import DraftOrder, DraftOrderItem, FailedOrder, Order, OrderItem, ThanksMessage
from .zr_service import delete_parcel, post_parcel, ZRServiceError


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = (
        "product", "product_name_snapshot_ar", "sku_snapshot",
        "selected_size_snapshot", "selected_color_snapshot",
        "quantity", "unit_price_da_snapshot",
    )
    fields = readonly_fields
    can_delete = False
    show_change_link = True
    verbose_name = "عنصر الطلب"
    verbose_name_plural = "عناصر الطلب (اضغط على عنصر لتعديل المقاس/اللون/الكمية)"


@admin.action(description="إرسال إلى ZR Express")
def post_to_zr_express(modeladmin, request, queryset):
    success, skipped, errors = 0, 0, 0

    for order in queryset.select_related("wilaya_ref", "baladia_ref", "hub_ref__wilaya").prefetch_related("items"):
        try:
            post_parcel(order)
            success += 1
        except ZRServiceError as exc:
            modeladmin.message_user(
                request,
                f"تعذّر إرسال الطلب {order.order_number}: {exc}",
                level="error",
            )
            errors += 1

    if success:
        modeladmin.message_user(
            request,
            f"تم إرسال {success} طلب/طلبات بنجاح إلى ZR Express.",
            level="success",
        )
    if skipped:
        modeladmin.message_user(
            request,
            f"تم تخطي {skipped} طلب/طلبات (مرسَلة مسبقاً أو ناقصة البيانات).",
            level="warning",
        )


@admin.action(description="حذف من ZR Express")
def delete_from_zr_express(modeladmin, request, queryset):
    success, errors = 0, 0

    for order in queryset:
        try:
            delete_parcel(order)
            success += 1
        except ZRServiceError as exc:
            modeladmin.message_user(
                request,
                f"تعذّر حذف الطلب {order.order_number}: {exc}",
                level="error",
            )
            errors += 1

    if success:
        modeladmin.message_user(
            request,
            f"تم حذف {success} طلب/طلبات بنجاح من ZR Express.",
            level="success",
        )


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        "order_number", "full_name", "phone", "shipping_type_display",
        "city", "grand_total_da", "status", "from_draft", "zr_submitted", "zr_status_display", "created_at",
    )
    list_filter = ("status", "shipping_type", "zr_submitted", "from_draft")
    list_editable = ("status",)
    search_fields = ("order_number", "full_name", "phone", "city", "baladia")
    autocomplete_fields = ("wilaya_ref", "baladia_ref", "hub_ref")
    readonly_fields = (
        "order_number", "subtotal_da", "grand_total_da",
        "cart", "created_at", "updated_at",
        "zr_submitted", "zr_customer_id", "zr_parcel_id", "zr_tracking_number", "zr_posted_at",
    )
    actions = [post_to_zr_express, delete_from_zr_express]
    inlines = [OrderItemInline]
    fieldsets = (
        ("الطلب", {"fields": ("order_number", "status", "cart")}),
        ("طريقة التوصيل", {"fields": ("shipping_type",)}),
        ("بيانات العميل", {"fields": ("full_name", "phone", "city", "baladia", "address_line", "notes")}),
        ("مراجع التوصيل (ZR)", {"fields": ("wilaya_ref", "baladia_ref", "hub_ref")}),
        ("الإجماليات", {"fields": ("subtotal_da", "shipping_da", "grand_total_da")}),
        ("ZR Express", {"fields": ("zr_submitted", "zr_customer_id", "zr_parcel_id", "zr_tracking_number", "zr_posted_at")}),
        ("معلومات إضافية", {"classes": ("collapse",), "fields": ("created_at", "updated_at")}),
    )

    @admin.display(description="التوصيل", ordering="shipping_type")
    def shipping_type_display(self, obj):
        if obj.shipping_type == Order.ShippingType.HOME:
            return format_html('<span style="color:#1a7a1a;font-weight:600">🏠 توصيل للبيت</span>')
        return format_html('<span style="color:#b56e00;font-weight:600">📦 مكتب التوصيل</span>')

    @admin.display(description="ZR Express")
    def zr_status_display(self, obj):
        if obj.zr_parcel_id:
            tracking = obj.zr_tracking_number or str(obj.zr_parcel_id)[:8]
            return format_html('<span style="color:#1a7a1a;font-weight:600">✓ {}</span>', tracking)
        return format_html('<span style="color:#999">—</span>')


class ParentSelect(forms.Select):
    """Tags each option with the id it belongs to, so draft_admin.js can show
    only a wilaya's baladias/hubs, or a product's sizes/colours."""

    def __init__(self, parent_of, child_of, **kwargs):
        super().__init__(**kwargs)
        self.parent_of = parent_of
        self.attrs["data-child-of"] = child_of

    def create_option(self, name, value, *args, **kwargs):
        option = super().create_option(name, value, *args, **kwargs)
        if value:
            option["attrs"]["data-parent"] = self.parent_of(value)
        return option


class DraftOrderForm(forms.ModelForm):
    class Meta:
        model = DraftOrder
        fields = "__all__"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for name, model in (("baladia", Baladia), ("hub", Hub)):
            if name not in self.fields:
                continue
            field = self.fields[name]
            field.widget = ParentSelect(lambda v: v.instance.wilaya_id, "wilaya")
            field.queryset = model.objects.filter(is_active=True).order_by(
                "name_ar" if model is Baladia else "name"
            )
            if model is Baladia:
                field.label_from_instance = lambda obj: obj.name_ar
            else:
                field.label_from_instance = lambda obj: obj.name
        if "wilaya" in self.fields:
            self.fields["wilaya"].label_from_instance = lambda w: f"({w.code}) {w.name_ar}"


class DraftOrderItemForm(forms.ModelForm):
    """Size and colour values are "<product id>:<name>", as names repeat
    between products."""

    size = forms.ChoiceField(required=False, label="المقاس")
    color = forms.ChoiceField(required=False, label="اللون")

    class Meta:
        model = DraftOrderItem
        fields = ("product", "size", "color", "quantity")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        item = self.instance
        for name, model, attr in (("size", ProductSize, "name"), ("color", ProductColor, "name_ar")):
            choices = [(f"{row.product_id}:{getattr(row, attr)}", getattr(row, attr)) for row in model.objects.all()]
            current = getattr(item, name)
            if current and item.product_id:
                value = f"{item.product_id}:{current}"
                if value not in dict(choices):
                    choices.append((value, current))
                self.initial[name] = value
            field = self.fields[name]
            field.widget = ParentSelect(lambda v: str(v).split(":", 1)[0], "product")
            field.choices = [("", "—")] + choices

    def clean(self):
        data = super().clean()
        for name in ("size", "color"):
            value = data.get(name) or ""
            product_id, _, label = value.partition(":")
            product = data.get("product")
            data[name] = label if product and product_id == str(product.pk) else ""
        return data


class DraftOrderItemInline(admin.TabularInline):
    model = DraftOrderItem
    form = DraftOrderItemForm
    extra = 0
    fields = ("product", "size", "color", "quantity", "unit_price_da")
    readonly_fields = ("unit_price_da",)

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        field = super().formfield_for_foreignkey(db_field, request, **kwargs)
        if db_field.name == "product":
            for flag in ("can_add_related", "can_change_related", "can_delete_related", "can_view_related"):
                setattr(field.widget, flag, False)
        return field


@admin.register(DraftOrder)
class DraftOrderAdmin(admin.ModelAdmin):
    """Shoppers who left a phone number without ordering: call them, complete
    the draft, then turn it into an order."""
    form = DraftOrderForm
    inlines = [DraftOrderItemInline]
    list_display = (
        "phone", "full_name", "items_summary", "subtotal_da", "wilaya", "contacted", "updated_at",
    )
    list_editable = ("contacted",)
    list_filter = ("contacted", "shipping_type")
    search_fields = ("phone", "full_name")
    fieldsets = (
        ("العميل", {"fields": ("contacted", "full_name", "phone")}),
        ("التوصيل", {"fields": ("shipping_type", "wilaya", "baladia", "hub", "address_line", "notes")}),
        ("الإجماليات", {"fields": ("subtotal_da", "shipping_da", "total_display")}),
        ("معلومات إضافية", {"classes": ("collapse",), "fields": ("created_at", "updated_at")}),
    )
    readonly_fields = ("subtotal_da", "total_display", "created_at", "updated_at")

    class Media:
        js = ("orders/draft_admin.js",)

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related("items__product")

    def has_add_permission(self, request):
        return False

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        field = super().formfield_for_foreignkey(db_field, request, **kwargs)
        for flag in ("can_add_related", "can_change_related", "can_delete_related", "can_view_related"):
            setattr(field.widget, flag, False)
        return field

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)
        reprice(form.instance)

    def response_change(self, request, obj):
        if "_convert" not in request.POST:
            return super().response_change(request, obj)
        # The edits on screen are already saved at this point.
        if not request.user.has_perm("orders.add_order"):
            self.message_user(request, "ليست لديك صلاحية إنشاء طلب.", level="error")
            return HttpResponseRedirect(request.path)
        try:
            order = convert_to_order(DraftOrder.objects.get(pk=obj.pk))
        except DraftIncomplete as exc:
            self.message_user(request, "لم يتم إنشاء الطلب. ينقص: " + "، ".join(exc.args[0]), level="error")
            return HttpResponseRedirect(request.path)
        self.message_user(request, f"تم إنشاء الطلب {order.order_number}.", level="success")
        return HttpResponseRedirect(reverse("admin:orders_order_change", args=[order.pk]))

    @admin.display(description="الإجمالي مع التوصيل (دج)")
    def total_display(self, obj):
        fee = delivery_fee(obj)
        return "— (اختر الولاية ثم احفظ)" if fee is None else f"{obj.subtotal_da + fee} (التوصيل {fee})"

    @admin.display(description="المنتجات")
    def items_summary(self, obj):
        return format_html_join(
            format_html("<br>"), "{} × {} {}",
            (
                (i.quantity, i.product.name_ar if i.product else "—", " / ".join(v for v in (i.size, i.color) if v))
                for i in obj.items.all()
            ),
        )


@admin.register(FailedOrder)
class FailedOrderAdmin(admin.ModelAdmin):
    """Dead-letter view for Phase 5 order writes that exhausted retries.

    A customer was told this order number was placed and it never made it
    into Postgres — these need a human to call the customer and re-enter
    the order by hand, not a code fix.
    """
    list_display = ("order_number", "cart_id", "retries", "created_at")
    search_fields = ("order_number",)
    readonly_fields = ("cart_id", "order_number", "payload", "error_message", "retries", "created_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(ThanksMessage)
class ThanksMessageAdmin(admin.ModelAdmin):
    list_display = ("short_body", "is_active", "updated_at")
    list_editable = ("is_active",)
    fields = ("body", "is_active")

    @admin.display(description="الرسالة")
    def short_body(self, obj):
        return obj.body[:80] + "..." if len(obj.body) > 80 else obj.body


class OrderItemAdminForm(forms.ModelForm):
    class Meta:
        model = OrderItem
        fields = "__all__"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        product = self.instance.product if self.instance.pk else None
        if not product:
            return

        sizes = list(product.sizes.values_list("name", flat=True))
        current_size = self.instance.selected_size_snapshot
        if current_size and current_size not in sizes:
            sizes.append(current_size)
        self.fields["selected_size_snapshot"] = forms.ChoiceField(
            choices=[("", "—")] + [(s, s) for s in sizes],
            required=False, label="المقاس",
        )

        colors = list(product.colors.values_list("name_ar", flat=True))
        current_color = self.instance.selected_color_snapshot
        if current_color and current_color not in colors:
            colors.append(current_color)
        self.fields["selected_color_snapshot"] = forms.ChoiceField(
            choices=[("", "—")] + [(c, c) for c in colors],
            required=False, label="اللون",
        )


@admin.register(OrderItem)
class OrderItemAdmin(admin.ModelAdmin):
    form = OrderItemAdminForm
    list_display = (
        "order", "product_name_snapshot_ar", "sku_snapshot",
        "selected_size_snapshot", "selected_color_snapshot",
        "quantity", "unit_price_da_snapshot",
    )
    search_fields = ("order__order_number", "sku_snapshot", "product_name_snapshot_ar")
    # Snapshot fields describing which product/line this is stay locked;
    # size, color and quantity remain editable so staff can amend an item
    # after the customer calls in to change them.
    readonly_fields = (
        "order", "product", "product_name_snapshot_ar", "sku_snapshot",
        "unit_price_da_snapshot",
    )
    fields = (
        "order", "product", "product_name_snapshot_ar", "sku_snapshot",
        "selected_size_snapshot", "selected_color_snapshot",
        "quantity", "unit_price_da_snapshot",
    )

    def save_model(self, request, obj, form, change):
        # Staff switched the size/colour: charge that variant's price. Products
        # without variant prices keep the price the customer ordered at.
        variant_changed = {"selected_size_snapshot", "selected_color_snapshot"} & set(form.changed_data)
        if variant_changed and obj.product and obj.product.variant_prices.exists():
            obj.unit_price_da_snapshot = resolve_price(
                obj.product, obj.selected_size_snapshot, obj.selected_color_snapshot,
            )
        super().save_model(request, obj, form, change)
        order = obj.order
        order.subtotal_da = sum((item.line_total for item in order.items.all()), Decimal("0.00"))
        order.grand_total_da = order.subtotal_da + order.shipping_da
        order.save(update_fields=["subtotal_da", "grand_total_da"])
