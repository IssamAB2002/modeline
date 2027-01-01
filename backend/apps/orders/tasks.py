import logging
from decimal import Decimal

import requests
from celery import Task, shared_task
from django.db import IntegrityError, OperationalError, transaction

from . import meta_capi
from .models import DraftOrder, FailedOrder, Order, OrderItem
from apps.cart.models import Cart

logger = logging.getLogger(__name__)


@shared_task(
    bind=True,
    autoretry_for=(requests.RequestException,),
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
    max_retries=3,
)
def send_purchase_event_task(self, order_id, client_ip, user_agent, fbp, fbc):
    try:
        order = Order.objects.prefetch_related("items__product").get(pk=order_id)
    except Order.DoesNotExist:
        logger.warning("Meta CAPI task: order %s no longer exists, skipping", order_id)
        return

    meta_capi.send_purchase_event(
        order, client_ip=client_ip, user_agent=user_agent, fbp=fbp, fbc=fbc,
    )


@shared_task(
    bind=True,
    autoretry_for=(requests.RequestException,),
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
    max_retries=3,
)
def send_lead_event_task(self, draft_id, page_url):
    try:
        draft = (DraftOrder.objects.select_related("wilaya", "baladia")
                 .prefetch_related("items").get(pk=draft_id))
    except DraftOrder.DoesNotExist:
        return  # ordered in the meantime: the Purchase event covers it

    meta_capi.send_lead_event(draft, page_url=page_url)


class OrderWriteTask(Task):
    """Dead-letters an order write that exhausted every retry.

    The customer was already told their order number — this is the only
    remaining trace of it, so it has to land somewhere visible, not just a
    line in the worker log.
    """

    def on_failure(self, exc, task_id, args, kwargs, einfo):
        cart_id, order_number, order_fields, items = args[:4]
        logger.critical(
            "Order creation permanently failed for cart %s / order %s after %s retries: %s",
            cart_id, order_number, self.request.retries, exc,
        )
        FailedOrder.objects.create(
            cart_id=cart_id,
            order_number=order_number,
            payload={"order_fields": order_fields, "items": items},
            error_message=str(exc),
            retries=self.request.retries,
        )


@shared_task(
    base=OrderWriteTask,
    bind=True,
    acks_late=True,
    reject_on_worker_lost=True,
    autoretry_for=(OperationalError,),
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
    max_retries=5,
)
def create_order_task(
    self, cart_id, order_number, order_fields, items,
    meta_client_ip, meta_user_agent, meta_fbp, meta_fbc,
):
    decimal_fields = ("subtotal_da", "shipping_da", "grand_total_da")
    fields = {
        k: (Decimal(v) if k in decimal_fields else v)
        for k, v in order_fields.items()
    }

    try:
        with transaction.atomic():
            order = Order.objects.create(cart_id=cart_id, order_number=order_number, **fields)
            OrderItem.objects.bulk_create([
                OrderItem(
                    order=order,
                    product_id=item["product_id"],
                    quantity=item["quantity"],
                    unit_price_da_snapshot=Decimal(item["unit_price_da_snapshot"]),
                    sku_snapshot=item["sku_snapshot"],
                    product_name_snapshot_ar=item["product_name_snapshot_ar"],
                    selected_size_snapshot=item["selected_size_snapshot"],
                    selected_color_snapshot=item["selected_color_snapshot"],
                )
                for item in items
            ])
            Cart.objects.filter(pk=cart_id).update(status=Cart.Status.CONVERTED)
    except IntegrityError:
        if Order.objects.filter(cart_id=cart_id).exists():
            logger.info(
                "Order for cart %s (order %s) already created — idempotent retry, skipping.",
                cart_id, order_number,
            )
            return
        raise

    send_purchase_event_task.delay(order.id, meta_client_ip, meta_user_agent, meta_fbp, meta_fbc)
