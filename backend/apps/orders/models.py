import uuid
from decimal import Decimal

from django.core.validators import MinValueValidator
from django.db import models

from apps.cart.models import Cart
from apps.shop.models import Product


def generate_order_number() -> str:
    return "ORD-" + uuid.uuid4().hex[:8].upper()


class Order(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "قيد الانتظار"
        PROCESSING = "processing", "قيد التأكيد"
        MESSAGE_SENT = "message_sent", "تم ارسال رسالة"
        SHIPPED = "shipped", "مؤكدة"
        DELIVERED = "delivered", "لم يتم الرد"
        CANCELLED = "cancelled", "ملغى"

    class ShippingType(models.TextChoices):
        HOME = "home", "توصيل للبيت"
        DESK = "desk", "مكتب التوصيل"

    order_number = models.CharField(max_length=20, unique=True, editable=False, verbose_name='رقم الطلب')
    status = models.CharField(
        max_length=15, choices=Status.choices, default=Status.PENDING, verbose_name='الحالة'
    )
    cart = models.OneToOneField(
        Cart,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="order",
        verbose_name='السلة',
    )

    # Totals
    subtotal_da = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), verbose_name='المجموع الجزئي (دج)'
    )
    shipping_da = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), verbose_name='الشحن (دج)'
    )
    grand_total_da = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), verbose_name='المجموع الكلي (دج)'
    )

    # Shipping method
    shipping_type = models.CharField(
        max_length=10, choices=ShippingType.choices, default=ShippingType.HOME, verbose_name='طريقة التوصيل'
    )

    # Customer / delivery
    full_name = models.CharField(max_length=200, verbose_name='الاسم الكامل')
    phone = models.CharField(max_length=30, verbose_name='الهاتف')
    city = models.CharField(max_length=100, blank=True, default='', verbose_name='الولاية')
    baladia = models.CharField(max_length=100, blank=True, default='', verbose_name='البلدية')
    address_line = models.CharField(max_length=400, blank=True, default='', verbose_name='العنوان')
    notes = models.TextField(blank=True, verbose_name='ملاحظات')

    # ZR Express linkage — FK refs carry the UUIDs needed for parcel posting
    wilaya_ref = models.ForeignKey(
        'shop.Wilaya', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='orders', verbose_name='الولاية (مرجع)',
    )
    baladia_ref = models.ForeignKey(
        'shop.Baladia', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='orders', verbose_name='البلدية (مرجع)',
    )
    hub_ref = models.ForeignKey(
        'shop.Hub', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='orders', verbose_name='المكتب (مرجع)',
    )
    zr_submitted = models.BooleanField(default=False, verbose_name='مرسَل لـ ZR')
    zr_customer_id = models.UUIDField(null=True, blank=True, verbose_name='معرّف ZR للعميل')
    zr_parcel_id = models.UUIDField(null=True, blank=True, verbose_name='معرّف ZR للطرد')
    zr_tracking_number = models.CharField(max_length=50, blank=True, default='', verbose_name='رقم التتبع ZR')
    zr_posted_at = models.DateTimeField(null=True, blank=True, verbose_name='تاريخ الإرسال لـ ZR')
    from_draft = models.BooleanField(default=False, editable=False, verbose_name='من طلب غير مكتمل')

    created_at = models.DateTimeField(auto_now_add=True, verbose_name='تاريخ الطلب')
    updated_at = models.DateTimeField(auto_now=True, verbose_name='آخر تعديل')

    class Meta:
        ordering = ("-created_at",)
        verbose_name = "طلب"
        verbose_name_plural = "الطلبات"

    def __str__(self):
        return f"{self.order_number} ({self.status})"

    def save(self, *args, **kwargs):
        if not self.order_number:
            self.order_number = generate_order_number()
        super().save(*args, **kwargs)


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items", verbose_name='الطلب')
    product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="order_items",
        verbose_name='المنتج',
    )
    quantity = models.PositiveIntegerField(verbose_name='الكمية')
    unit_price_da_snapshot = models.DecimalField(max_digits=10, decimal_places=2, verbose_name='سعر الوحدة (دج)')
    sku_snapshot = models.CharField(max_length=64, blank=True, verbose_name='رمز المنتج')
    product_name_snapshot_ar = models.CharField(max_length=220, blank=True, verbose_name='اسم المنتج')
    selected_size_snapshot = models.CharField(max_length=50, blank=True, default='', verbose_name='المقاس')
    selected_color_snapshot = models.CharField(max_length=50, blank=True, default='', verbose_name='اللون')

    class Meta:
        verbose_name = "عنصر الطلب"
        verbose_name_plural = "عناصر الطلب"

    def __str__(self):
        return f"{self.quantity}× {self.sku_snapshot} in {self.order.order_number}"

    @property
    def line_total(self) -> Decimal:
        return self.unit_price_da_snapshot * self.quantity


THANKS_MESSAGE_CACHE_KEY = "singleton:thanks_message"


class ThanksMessage(models.Model):
    body = models.TextField(verbose_name='نص الرسالة')
    is_active = models.BooleanField(default=True, verbose_name='نشطة')
    created_at = models.DateTimeField(auto_now_add=True, verbose_name='تاريخ الإنشاء')
    updated_at = models.DateTimeField(auto_now=True, verbose_name='آخر تعديل')

    class Meta:
        verbose_name = "رسالة الشكر"
        verbose_name_plural = "رسائل الشكر"

    def __str__(self):
        return self.body[:60]


class FailedOrder(models.Model):
    """Dead-letter record for an order write that exhausted Celery retries.

    Written by `create_order_task`'s failure hook — the order the customer
    was told was placed (order_number was already generated and returned to
    them) never made it into Postgres, so this is the only remaining record
    of it until staff intervene.
    """
    cart_id = models.IntegerField(verbose_name='معرّف السلة')
    order_number = models.CharField(max_length=20, verbose_name='رقم الطلب')
    payload = models.JSONField(verbose_name='بيانات الطلب')
    error_message = models.TextField(verbose_name='رسالة الخطأ')
    retries = models.PositiveIntegerField(default=0, verbose_name='عدد المحاولات')
    created_at = models.DateTimeField(auto_now_add=True, verbose_name='تاريخ الفشل')

    class Meta:
        ordering = ("-created_at",)
        verbose_name = "طلب فاشل"
        verbose_name_plural = "الطلبات الفاشلة"

    def __str__(self):
        return f"{self.order_number} (cart #{self.cart_id})"


class DraftOrder(models.Model):
    """Checkout details of a shopper who typed a valid phone but hasn't ordered.

    Not an Order on purpose: no Purchase event, no ZR Express. One per browser;
    deleted as soon as that browser or phone places an order.
    """
    session_key = models.CharField(max_length=40, unique=True, editable=False)
    phone = models.CharField(max_length=20, db_index=True, verbose_name='الهاتف')
    full_name = models.CharField(max_length=200, blank=True, default='', verbose_name='الاسم الكامل')
    shipping_type = models.CharField(
        max_length=10, choices=Order.ShippingType.choices, default=Order.ShippingType.HOME,
        verbose_name='طريقة التوصيل',
    )
    wilaya = models.ForeignKey(
        'shop.Wilaya', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='+', verbose_name='الولاية',
    )
    baladia = models.ForeignKey(
        'shop.Baladia', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='+', verbose_name='البلدية',
    )
    hub = models.ForeignKey(
        'shop.Hub', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='+', verbose_name='مكتب التوصيل',
    )
    address_line = models.CharField(max_length=400, blank=True, default='', verbose_name='العنوان')
    notes = models.TextField(blank=True, default='', verbose_name='ملاحظات')
    subtotal_da = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), verbose_name='مجموع المنتجات (دج)'
    )
    shipping_da = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True, verbose_name='رسوم التوصيل (دج)',
        help_text='اتركه فارغاً لحساب السعر حسب الولاية.',
    )
    # Set once staff save the draft: the shopper's browser stops overwriting it.
    locked = models.BooleanField(default=False, editable=False)
    # Kept from the shopper's browser for the Purchase event sent on conversion.
    client_ip = models.CharField(max_length=45, blank=True, default='', editable=False)
    user_agent = models.TextField(blank=True, default='', editable=False)
    fbp = models.CharField(max_length=255, blank=True, default='', editable=False)
    fbc = models.CharField(max_length=500, blank=True, default='', editable=False)
    contacted = models.BooleanField(default=False, verbose_name='تم الاتصال')
    created_at = models.DateTimeField(auto_now_add=True, verbose_name='تاريخ الإنشاء')
    updated_at = models.DateTimeField(auto_now=True, verbose_name='آخر تعديل')

    class Meta:
        ordering = ("-updated_at",)
        verbose_name = "طلب غير مكتمل"
        verbose_name_plural = "الطلبات غير المكتملة"

    def __str__(self):
        return self.phone


class DraftOrderItem(models.Model):
    draft = models.ForeignKey(DraftOrder, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(
        Product, on_delete=models.SET_NULL, null=True, related_name="+", verbose_name='المنتج',
    )
    size = models.CharField(max_length=50, blank=True, default='', verbose_name='المقاس')
    color = models.CharField(max_length=80, blank=True, default='', verbose_name='اللون')
    quantity = models.PositiveIntegerField(default=1, validators=[MinValueValidator(1)], verbose_name='الكمية')
    unit_price_da = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00"), verbose_name='سعر الوحدة (دج)'
    )

    class Meta:
        verbose_name = "منتج"
        verbose_name_plural = "المنتجات"

    def __str__(self):
        return f"{self.quantity}× {self.product or '—'}"
