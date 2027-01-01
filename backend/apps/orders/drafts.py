"""Saving and clearing draft orders (see models.DraftOrder)."""
import logging
import re
from decimal import Decimal

from django.core.cache import cache
from django.db import transaction
from django.db.models import Q

from apps.cart.models import Cart
from apps.shop.delivery import shipping_fee
from apps.shop.models import Baladia, Hub, Product, Wilaya
from apps.shop.pricing import resolve_price

from .meta_capi import own_page_url, remember_context
from .models import DraftOrder, DraftOrderItem, Order, OrderItem
from .tasks import send_lead_event_task, send_purchase_event_task

logger = logging.getLogger(__name__)

ALGERIA_PHONE_RE = re.compile(r"^0[567]\d{8}$")  # after normalize_phone

# How long after an order late draft saves from the same browser or phone are
# ignored. The Order row is written later by Celery, so it can't be checked.
ORDER_BLOCK_SECONDS = 120


def normalize_phone(phone):
    """One spelling per number: +213 781 61-20-93 -> 0781612093."""
    cleaned = re.sub(r"[\s-]", "", phone or "")
    return re.sub(r"^\+?213", "0", cleaned)


def _block_keys(session_key, phone):
    keys = [f"draft_block:phone:{phone}"]
    if session_key:
        keys.append(f"draft_block:session:{session_key}")
    return keys


def _draft_lines(data):
    """The choice on screen, or the cart, as unsaved items. Priced here."""
    if data.get("cart_id"):
        cart = Cart.objects.filter(pk=data["cart_id"], status=Cart.Status.ACTIVE).first()
        return [
            DraftOrderItem(
                product_id=i.product_id, size=i.selected_size or "", color=i.selected_color or "",
                quantity=i.quantity, unit_price_da=i.unit_price_da_snapshot,
            )
            for i in (cart.items.all() if cart else [])
        ]
    products = Product.objects.in_bulk([i["product_id"] for i in data.get("items", [])])
    return [
        DraftOrderItem(
            product=products[i["product_id"]], size=i["size"], color=i["color"], quantity=i["quantity"],
            unit_price_da=resolve_price(products[i["product_id"]], i["size"], i["color"]),
        )
        for i in data.get("items", []) if i["product_id"] in products
    ]


def _total(lines):
    return sum((line.unit_price_da * line.quantity for line in lines), Decimal("0.00"))


@transaction.atomic
def save_draft(data, tracking, page_url=""):
    """Create or update this browser's draft from validated serializer data.

    A new draft is a new lead: its Lead event is queued and its details are
    returned so the browser can send the same event. Otherwise returns None.
    """
    session_key, phone = data["session_key"], data["phone"]
    if cache.get_many(_block_keys(session_key, phone)):
        return
    previous = DraftOrder.objects.select_for_update().filter(session_key=session_key).first()
    if previous and previous.locked:
        return  # staff have edited it
    lines = _draft_lines(data)
    if not lines:
        return
    home = data["shipping_type"] == "home"
    wilaya = Wilaya.objects.filter(pk=data["wilaya_id"]).first() if data["wilaya_id"] else None
    area_model, area_id = (Baladia, data["baladia_id"]) if home else (Hub, data["hub_id"])
    area = area_model.objects.filter(pk=area_id, wilaya=wilaya).first() if wilaya and area_id else None
    fields = {
        "phone": phone,
        "full_name": data["full_name"],
        "shipping_type": data["shipping_type"],
        "wilaya": wilaya,
        "baladia": area if home else None,
        "hub": None if home else area,
        "address_line": data["address_line"] if home else "",
        "subtotal_da": _total(lines),
        **tracking,
    }
    # A new number on the same browser is a new person to call.
    if previous and previous.phone != phone:
        fields["contacted"] = False
    draft, created = DraftOrder.objects.update_or_create(session_key=session_key, defaults=fields)
    draft.items.all().delete()
    for line in lines:
        line.draft = draft
    DraftOrderItem.objects.bulk_create(lines)
    if not created:
        return

    def queue_lead():
        try:
            send_lead_event_task.delay(draft.pk, own_page_url(page_url))
        except Exception:
            logger.warning("Could not queue the Lead event for draft %s", draft.pk, exc_info=True)

    transaction.on_commit(queue_lead)
    return {
        "lead_id": draft.pk,
        "content_ids": [str(line.product_id) for line in lines],
        "num_items": sum(line.quantity for line in lines),
        "value": float(fields["subtotal_da"]),
    }


def reprice(draft):
    """After a staff edit: current prices for every line, and freeze the draft."""
    lines = list(draft.items.select_related("product"))
    for line in lines:
        if line.product:
            line.unit_price_da = resolve_price(line.product, line.size, line.color)
            line.save(update_fields=["unit_price_da"])
    draft.subtotal_da = _total(lines)
    draft.locked = True
    draft.save(update_fields=["subtotal_da", "locked", "updated_at"])


def delivery_fee(draft):
    """The staff override if set, else the wilaya's price; None without a wilaya."""
    if draft.shipping_da is not None:
        return draft.shipping_da
    return shipping_fee(draft.wilaya, draft.shipping_type) if draft.wilaya else None


def _missing(draft, lines):
    problems = []
    if len(draft.full_name.strip()) < 2:
        problems.append("الاسم الكامل")
    if not ALGERIA_PHONE_RE.match(normalize_phone(draft.phone)):
        problems.append("رقم هاتف صحيح")
    if not draft.wilaya:
        problems.append("الولاية")
    if draft.shipping_type == Order.ShippingType.HOME:
        if not draft.baladia or draft.baladia.wilaya_id != draft.wilaya_id:
            problems.append("البلدية")
    elif not draft.hub or draft.hub.wilaya_id != draft.wilaya_id:
        problems.append("مكتب التوصيل")
    if not lines:
        problems.append("منتج واحد على الأقل")
    for line in lines:
        product = line.product
        if not product:
            problems.append("المنتج في أحد الأسطر")
            continue
        sizes = [s.name for s in product.sizes.all()]
        colors = [c.name_ar for c in product.colors.all()]
        if sizes and line.size not in sizes:
            problems.append(f"المقاس ({product.name_ar})")
        if colors and line.color not in colors:
            problems.append(f"اللون ({product.name_ar})")
    return problems


class DraftIncomplete(Exception):
    """Carries the list of what is missing."""


@transaction.atomic
def convert_to_order(draft):
    """Turn a completed draft into a confirmed order and delete the draft."""
    lines = list(draft.items.select_related("product"))
    missing = _missing(draft, lines)
    if missing:
        raise DraftIncomplete(missing)

    home = draft.shipping_type == Order.ShippingType.HOME
    shipping = delivery_fee(draft)
    subtotal = _total(lines)
    order = Order.objects.create(
        status=Order.Status.SHIPPED,  # shown as "مؤكدة"
        from_draft=True,
        full_name=draft.full_name.strip(),
        phone=draft.phone,
        shipping_type=draft.shipping_type,
        city=draft.wilaya.name_ar,
        baladia=draft.baladia.name_ar if home else "",
        address_line=draft.address_line if home else "",
        notes=draft.notes,
        wilaya_ref=draft.wilaya,
        baladia_ref=draft.baladia if home else None,
        hub_ref=None if home else draft.hub,
        subtotal_da=subtotal,
        shipping_da=shipping,
        grand_total_da=subtotal + shipping,
    )
    OrderItem.objects.bulk_create([
        OrderItem(
            order=order, product=line.product, quantity=line.quantity,
            unit_price_da_snapshot=line.unit_price_da,
            sku_snapshot=line.product.sku or "",
            product_name_snapshot_ar=line.product.name_ar,
            selected_size_snapshot=line.size,
            selected_color_snapshot=line.color,
        )
        for line in lines
    ])

    event = (order.id, draft.client_ip, draft.user_agent, draft.fbp, draft.fbc)
    session_key, phone = draft.session_key, draft.phone
    draft.delete()

    def after_commit():
        clear_drafts(session_key, phone)
        remember_context(order.order_number, visitor_id=session_key)
        try:
            send_purchase_event_task.delay(*event)
        except Exception:
            logger.warning("Could not queue the Purchase event for order %s", order.order_number, exc_info=True)

    transaction.on_commit(after_commit)
    return order


def clear_drafts(session_key, phone):
    """An order was placed. Never raises: a draft must not block checkout."""
    phone = normalize_phone(phone)
    try:
        cache.set_many(dict.fromkeys(_block_keys(session_key, phone), True), ORDER_BLOCK_SECONDS)
        match = Q(phone=phone)
        if session_key:
            match |= Q(session_key=session_key)
        DraftOrder.objects.filter(match).delete()
    except Exception:
        logger.exception("Could not clear draft orders")
