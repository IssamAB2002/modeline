import logging

import requests
from celery import shared_task
from django.conf import settings

from .delivery import refresh_minimums

logger = logging.getLogger(__name__)


@shared_task
def refresh_delivery_minimums_task():
    """Recompute the lowest home and desk delivery prices (see delivery.py)."""
    refresh_minimums()


@shared_task(
    autoretry_for=(requests.RequestException,),
    retry_backoff=True,
    retry_backoff_max=30,
    retry_jitter=True,
    max_retries=3,
)
def revalidate_frontend_task(tags):
    """Tell Next.js to drop its cached product pages/data for `tags`.

    If every retry fails, the pages still refresh on their own within
    PRODUCT_REVALIDATE seconds (frontend-nextjs/lib/server-api.js), so a
    failure here only delays an admin edit, it never leaves it stale forever.
    """
    url = settings.NEXTJS_REVALIDATE_URL
    secret = settings.NEXTJS_REVALIDATE_SECRET
    if not url or not secret:
        return

    response = requests.post(
        url,
        json={"tags": list(tags)},
        headers={"Authorization": f"Bearer {secret}"},
        timeout=5,
    )
    response.raise_for_status()
