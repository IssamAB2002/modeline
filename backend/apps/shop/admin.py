import io

from django import forms
from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.core.management import call_command
from django.shortcuts import redirect
from django.template.response import TemplateResponse
from django.urls import path
from django.utils.html import format_html

from . import image_maintenance
from .models import (
    Baladia, Category, Hub, Product, ProductColor, ProductImage, ProductReview, ProductSize,
    ProductVariantPrice, Wilaya,
)


# ── Color picker widget ─────────────────────────────────────────────────────

class ColorPickerWidget(forms.TextInput):
    """Renders an HTML5 <input type="color"> with a hex text field alongside."""

    input_type = "color"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.attrs.update({
            "style": "width:60px;height:38px;padding:2px;border:1px solid #ccc;cursor:pointer;vertical-align:middle;",
        })


class ProductColorForm(forms.ModelForm):
    hex = forms.CharField(
        # A colour input always submits a value (black). Without this initial,
        # an untouched row counts as filled in and blocks saving the product.
        initial="#000000",
        widget=ColorPickerWidget(),
        label="اللون",
        help_text="انقر على المربع لاختيار اللون",
    )

    class Meta:
        model = ProductColor
        fields = ("name_ar", "hex", "order")


# ── Inlines ─────────────────────────────────────────────────────────────────

class ProductSizeInline(admin.TabularInline):
    model = ProductSize
    extra = 0
    fields = ("name", "order")
    verbose_name = "مقاس"
    verbose_name_plural = "المقاسات — أضف مقاساً في كل سطر"


class ProductColorInline(admin.TabularInline):
    model = ProductColor
    form = ProductColorForm
    extra = 0
    fields = ("name_ar", "hex", "color_preview", "order")
    readonly_fields = ("color_preview",)
    verbose_name = "لون"
    verbose_name_plural = "الألوان — اختر اللون وأدخل اسمه بالعربية"

    @admin.display(description="معاينة")
    def color_preview(self, obj):
        if obj and obj.pk and obj.hex:
            return format_html(
                '<div style="background:{};width:38px;height:38px;border-radius:4px;'
                'border:1px solid #ccc;display:inline-block;vertical-align:middle;"></div>',
                obj.hex,
            )
        return "—"


class ProductVariantPriceFormSet(forms.BaseInlineFormSet):
    def clean(self):
        super().clean()
        # self.instance already carries the base price being saved.
        base = self.instance.price
        seen = set()
        for form in self.forms:
            data = getattr(form, "cleaned_data", None)
            if not data or data.get("DELETE"):
                continue
            size, color, price = data.get("size"), data.get("color"), data.get("price")
            if not size and not color:
                form.add_error(None, "اختر مقاساً أو لوناً.")
                continue
            key = (size.pk if size else None, color.pk if color else None)
            if key in seen:
                form.add_error(None, "هذا المقاس/اللون مكرر.")
            seen.add(key)
            if base is not None and price is not None and price < base:
                form.add_error(
                    "price",
                    f"أقل من السعر الأساسي ({base}). ضع أرخص سعر في خانة «السعر» أعلاه.",
                )


class ProductVariantPriceInline(admin.TabularInline):
    model = ProductVariantPrice
    formset = ProductVariantPriceFormSet
    extra = 0
    fields = ("size", "color", "price", "old_price")
    verbose_name = "سعر"
    verbose_name_plural = (
        "أسعار حسب المقاس/اللون — «السعر» أعلاه هو الأرخص، أضف هنا الأغلى فقط "
        "(احفظ المقاسات والألوان أولاً)"
    )

    def get_formset(self, request, obj=None, **kwargs):
        formset = super().get_formset(request, obj, **kwargs)
        for name, model in (("size", ProductSize), ("color", ProductColor)):
            field = formset.form.base_fields[name]
            field.queryset = model.objects.filter(product=obj) if obj else model.objects.none()
            # Sizes and colours are managed in their own tables above.
            field.widget.can_add_related = False
            field.widget.can_change_related = False
            field.widget.can_delete_related = False
        return formset


class ProductChangeListForm(forms.ModelForm):
    """Guards the editable price column in the product list."""

    def clean_price(self):
        price = self.cleaned_data["price"]
        cheaper = self.instance.variant_prices.filter(price__lt=price).order_by("price").first()
        if cheaper:
            raise forms.ValidationError(f"يوجد مقاس/لون بسعر أقل ({cheaper.price}).")
        return price


class ProductImageInline(admin.TabularInline):
    model = ProductImage
    extra = 0
    fields = ("image", "color", "alt_text", "order", "is_active", "preview")
    readonly_fields = ("preview",)
    ordering = ("order",)

    def get_formset(self, request, obj=None, **kwargs):
        formset = super().get_formset(request, obj, **kwargs)
        formset.form.base_fields["color"].queryset = (
            obj.colors.all() if obj is not None else ProductColor.objects.none()
        )
        return formset

    @admin.display(description="معاينة")
    def preview(self, obj):
        if obj and obj.image:
            return format_html(
                '<img src="{}" style="height:48px;border-radius:4px;" />',
                obj.image.url,
            )
        return "—"


# ── Category Admin ───────────────────────────────────────────────────────────

@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = (
        "thumbnail_preview",
        "name_ar",
        "parent",
        "order",
        "is_active",
        "is_featured",
        "is_gadget",
        "product_count",
        "updated_at",
    )
    list_filter = ("is_active", "is_featured", "is_gadget", "parent")
    list_editable = ("order", "is_active", "is_featured", "is_gadget")
    search_fields = ("name_ar", "slug")
    prepopulated_fields = {"slug": ("name_ar",)}
    autocomplete_fields = ("parent",)
    readonly_fields = ("created_at", "updated_at", "image_preview")

    fieldsets = (
        (
            "الهوية",
            {"fields": ("name_ar", "slug", "parent")},
        ),
        (
            "الصورة",
            {"fields": ("image", "image_preview")},
        ),
        (
            "العرض",
            {"fields": ("order", "is_active", "is_featured")},
        ),
        (
            "جادجت",
            {
                "fields": ("is_gadget",),
                "description": (
                    "عند التفعيل، تُعرض منتجات هذه الفئة بتصميم منفصل (ألوان وخط مختلفين) "
                    "ومعزول تماماً عن باقي المتجر."
                ),
            },
        ),
        (
            "SEO",
            {
                "classes": ("collapse",),
                "fields": ("meta_title", "meta_description"),
            },
        ),
        (
            "بيانات",
            {
                "classes": ("collapse",),
                "fields": ("created_at", "updated_at"),
            },
        ),
    )

    @admin.display(description="المنتجات")
    def product_count(self, obj):
        return obj.products.count()

    @admin.display(description="صورة")
    def thumbnail_preview(self, obj):
        if obj.image:
            return format_html(
                '<img src="{}" style="height:42px;width:42px;object-fit:cover;border-radius:4px;" />',
                obj.image.url,
            )
        return "—"

    @admin.display(description="معاينة")
    def image_preview(self, obj):
        if obj and obj.image:
            return format_html(
                '<img src="{}" style="max-height:240px;border-radius:6px;" />',
                obj.image.url,
            )
        return "لا توجد صورة."


# ── Product Admin ────────────────────────────────────────────────────────────

@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = (
        "thumbnail",
        "name_ar",
        "sku",
        "category",
        "price",
        "old_price_display",
        "stock_quantity",
        "availability",
        "badge",
        "is_active",
        "is_featured",
        "rating",
        "review_count",
    )
    list_filter = (
        "is_active",
        "is_featured",
        "is_new",
        "is_limited",
        "badge",
        "availability",
        "category",
        "material",
        "origin",
    )
    list_editable = (
        "price",
        "stock_quantity",
        "availability",
        "is_active",
        "is_featured",
    )
    search_fields = ("name_ar", "sku", "slug", "short_description_ar")
    prepopulated_fields = {"slug": ("name_ar",)}
    autocomplete_fields = ("category",)
    list_select_related = ("category",)
    list_per_page = 30
    date_hierarchy = "created_at"
    readonly_fields = (
        "created_at",
        "updated_at",
        "discount_percent",
        "is_on_sale",
        "image_preview",
        "video_preview",
    )
    save_on_top = True

    fieldsets = (
        (
            "الهوية",
            {
                "fields": (
                    "name_ar",
                    "slug",
                    "sku",
                    "category",
                )
            },
        ),
        (
            "الوصف",
            {"fields": ("short_description_ar", "description_ar", "care_instructions", "details")},
        ),
        (
            "التسعير",
            {
                "fields": (
                    "price",
                    "old_price",
                    "cost_price",
                    "is_on_sale",
                    "discount_percent",
                )
            },
        ),
        (
            "المخزون",
            {
                "fields": (
                    "track_inventory",
                    "stock_quantity",
                    "low_stock_threshold",
                    "availability",
                )
            },
        ),
        (
            "تفاصيل التراث",
            {"fields": ("origin", "material")},
        ),
        (
            "الشحن",
            {
                "classes": ("collapse",),
                "fields": ("weight_grams", "length_cm", "width_cm", "height_cm"),
            },
        ),
        (
            "الوسائط",
            {
                "fields": (
                    "image",
                    "image_url",
                    "image_preview",
                    "video",
                    "video_url",
                    "video_thumbnail",
                    "video_thumbnail_url",
                    "video_preview",
                )
            },
        ),
        (
            "التسويق",
            {"fields": (
                "is_active",
                "is_featured",
                "is_new",
                "is_limited",
                "badge",
            )},
        ),
        (
            "التقييمات",
            {"fields": ("rating", "review_count", "sales_count")},
        ),
        (
            "SEO",
            {
                "classes": ("collapse",),
                "fields": ("meta_title", "meta_description"),
            },
        ),
        (
            "بيانات",
            {
                "classes": ("collapse",),
                "fields": ("created_at", "updated_at"),
            },
        ),
    )

    inlines = [ProductSizeInline, ProductColorInline, ProductVariantPriceInline, ProductImageInline]

    def get_changelist_form(self, request, **kwargs):
        return ProductChangeListForm

    def get_urls(self):
        return [
            path(
                "optimize-images/",
                self.admin_site.admin_view(self.optimize_images_view),
                name="shop_product_optimize_images",
            ),
        ] + super().get_urls()

    def optimize_images_view(self, request):
        """Superuser page: optimize old uploads in batches, then delete unused
        files after showing the list. See image_maintenance.py."""
        if not request.user.is_superuser:
            raise PermissionDenied

        if request.method == "POST":
            action = request.POST.get("action")
            if action == "optimize":
                # Under gunicorn's 30-second request timeout.
                done, remaining, errors = image_maintenance.optimize(time_budget=15)
                self.message_user(request, f"تم تحسين {done} صورة. المتبقي: {remaining}.")
                for error in errors[:10]:
                    self.message_user(request, error, level=messages.ERROR)
            elif action == "delete":
                try:
                    count, freed = image_maintenance.delete_orphans()
                except RuntimeError as exc:
                    self.message_user(request, str(exc), level=messages.ERROR)
                else:
                    self.message_user(request, f"حُذف {count} ملف ({freed / 1024 / 1024:.1f} MB).")
            return redirect("admin:shop_product_optimize_images")

        pending, broken = image_maintenance.scan()
        orphans = [] if pending else image_maintenance.find_orphans()
        return TemplateResponse(request, "admin/shop/optimize_images.html", {
            **self.admin_site.each_context(request),
            "title": "تحسين صور المتجر",
            "pending": pending,
            "broken": broken,
            "orphans": orphans,
            "orphans_size": sum(size for _name, size in orphans),
        })

    @admin.display(description="السعر القديم")
    def old_price_display(self, obj):
        return f"{obj.old_price:,.2f} DA" if obj.old_price else "—"

    @admin.display(description="صورة")
    def thumbnail(self, obj):
        if obj.image:
            return format_html(
                '<img src="{}" style="height:42px;width:42px;object-fit:cover;'
                'border-radius:4px;" />',
                obj.image.url,
            )
        if obj.image_url:
            return format_html(
                '<img src="{}" style="height:42px;width:42px;object-fit:cover;'
                'border-radius:4px;" />',
                obj.image_url,
            )
        return "—"

    @admin.display(description="معاينة")
    def image_preview(self, obj):
        if obj and obj.image:
            return format_html(
                '<img src="{}" style="max-height:240px;border-radius:6px;" />',
                obj.image.url,
            )
        if obj and obj.image_url:
            return format_html(
                '<img src="{}" style="max-height:240px;border-radius:6px;" />',
                obj.image_url,
            )
        return "لا توجد صورة."

    @admin.display(description="معاينة الفيديو")
    def video_preview(self, obj):
        if not obj:
            return "لا يوجد فيديو."
        video_src = obj.video.url if obj.video else obj.video_url
        if not video_src:
            return "لا يوجد فيديو."
        poster_src = obj.video_thumbnail.url if obj.video_thumbnail else obj.video_thumbnail_url
        return format_html(
            '<video src="{}" poster="{}" controls muted style="max-height:240px;border-radius:6px;"></video>',
            video_src,
            poster_src or "",
        )

    def get_queryset(self, request):
        return (
            super()
            .get_queryset(request)
            .select_related("category")
        )


# ── ProductImage Admin ───────────────────────────────────────────────────────

@admin.register(ProductImage)
class ProductImageAdmin(admin.ModelAdmin):
    list_display = ("preview", "product", "color", "order", "is_active", "updated_at")
    list_filter = ("is_active", "color")
    list_editable = ("order", "is_active")
    search_fields = ("product__name_ar", "alt_text")
    autocomplete_fields = ("product",)
    readonly_fields = ("preview", "created_at", "updated_at")

    @admin.display(description="صورة")
    def preview(self, obj):
        if obj and obj.image:
            return format_html(
                '<img src="{}" style="height:48px;border-radius:4px;" />',
                obj.image.url,
            )
        return "—"


# ── Wilaya Admin ─────────────────────────────────────────────────────────────

@admin.action(description="🔄 مزامنة المناطق والأسعار من ZR Express")
def sync_zr_territories_action(modeladmin, request, queryset):
    out = io.StringIO()
    try:
        call_command("sync_zr_territories", stdout=out, stderr=out)
        territories_output = out.getvalue()
        out.truncate(0); out.seek(0)
        call_command("sync_zr_rates", stdout=out, stderr=out)
        rates_output = out.getvalue()
        modeladmin.message_user(
            request,
            f"✅ اكتملت مزامنة المناطق والأسعار.\n\n[المناطق]\n{territories_output}\n\n[الأسعار]\n{rates_output}",
        )
    except Exception as exc:
        modeladmin.message_user(request, f"❌ خطأ أثناء المزامنة: {exc}", level="error")


@admin.register(Wilaya)
class WilayaAdmin(admin.ModelAdmin):
    list_display = ("code", "name_ar", "name_fr", "shipping_price_da", "shipping_price_home_da", "shipping_price_desk_da", "is_active")
    list_editable = ("shipping_price_da", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name_ar", "name_fr")
    ordering = ("code",)
    actions = [sync_zr_territories_action]


# ── Baladia Admin ─────────────────────────────────────────────────────────────

@admin.register(Baladia)
class BaladiaAdmin(admin.ModelAdmin):
    list_display = ("name_fr", "name_ar", "wilaya", "is_active")
    list_editable = ("is_active",)
    list_filter = ("is_active", "wilaya")
    search_fields = ("name_ar", "name_fr")
    autocomplete_fields = ("wilaya",)
    ordering = ("wilaya__code", "name_fr")


# ── Hub Admin ─────────────────────────────────────────────────────────────────

@admin.action(description="🔄 مزامنة مكاتب ZR Express")
def sync_zr_hubs_action(modeladmin, request, queryset):
    out = io.StringIO()
    try:
        call_command("sync_zr_hubs", stdout=out, stderr=out)
        modeladmin.message_user(request, f"✅ اكتملت مزامنة المكاتب.\n\n{out.getvalue()}")
    except Exception as exc:
        modeladmin.message_user(request, f"❌ خطأ أثناء المزامنة: {exc}", level="error")


@admin.register(Hub)
class HubAdmin(admin.ModelAdmin):
    list_display = ("name", "wilaya", "type", "is_pickup_point", "is_visible", "is_active")
    list_editable = ("is_active",)
    list_filter = ("is_active", "is_pickup_point", "is_visible", "type", "wilaya")
    search_fields = ("name", "street", "district", "wilaya__name_ar", "wilaya__name_fr")
    autocomplete_fields = ("wilaya",)
    ordering = ("wilaya__code", "name")
    actions = [sync_zr_hubs_action]


# ── ProductReview Admin ──────────────────────────────────────────────────────

@admin.register(ProductReview)
class ProductReviewAdmin(admin.ModelAdmin):
    list_display = ("reviewer_name", "product", "rating", "is_approved", "created_at")
    list_filter = ("is_approved", "rating")
    list_editable = ("is_approved",)
    search_fields = ("reviewer_name", "body", "product__name_ar")
    autocomplete_fields = ("product",)
    readonly_fields = ("created_at", "updated_at")
    ordering = ("-created_at",)
