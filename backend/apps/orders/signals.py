from django.core.cache import cache
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from .models import THANKS_MESSAGE_CACHE_KEY, ThanksMessage


@receiver(post_save, sender=ThanksMessage)
@receiver(post_delete, sender=ThanksMessage)
def invalidate_thanks_message_cache(sender, instance, **kwargs):
    cache.delete(THANKS_MESSAGE_CACHE_KEY)
