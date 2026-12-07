"""Bring already-uploaded images up to date, and remove files nothing uses.

Two separate steps, so the first is always safe:

* optimize: writes new files and repoints the database. Deletes nothing.
* cleanup: deletes media files no database row refers to. Refused while any
  image still needs optimizing, because pages may still be using old files.

Used by the admin page (admin.py) and `manage.py optimize_product_images`.
"""

import os
import re
import time
from urllib.parse import unquote

from django.apps import apps
from django.conf import settings
from django.db import models
from PIL import Image

from .models import Category, Product, ProductImage
from .utils import (
    generate_responsive_variants,
    optimize_image_file,
    share_image_name,
    variant_names,
)

# (model, field name, gets a link-preview image)
IMAGE_FIELDS = (
    (Product, "image", True),
    (Product, "video_thumbnail", False),
    (ProductImage, "image", False),
    (Category, "image", False),
)

# Only these file types are ever deleted.
CLEANABLE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".mp4", ".webm", ".mov", ".tmp")
# A file this new may belong to an upload that is still being saved.
MIN_ORPHAN_AGE_SECONDS = 60 * 60


def _needs_work(field_file, share):
    """None if the file is missing or unreadable, else True/False.

    "Needs work" means a size is missing, which is true of everything uploaded
    before the current RESPONSIVE_WIDTHS. Only the file header is read, so
    scanning stays fast, and a PNG that wouldn't shrink as JPEG can't stay
    pending forever.
    """
    storage = field_file.storage
    try:
        with storage.open(field_file.name, "rb") as fh:
            with Image.open(fh) as img:
                width = img.size[0]
    except Exception:
        return None
    return not all(storage.exists(n) for n in variant_names(field_file.name, width, share))


def scan():
    """(pending, broken): images still to optimize, and ones that can't be read."""
    pending, broken = [], []
    for model, field_name, share in IMAGE_FIELDS:
        for obj in model.objects.exclude(**{field_name: ""}).order_by("pk"):
            field_file = getattr(obj, field_name)
            if not field_file:
                continue
            state = _needs_work(field_file, share)
            if state is None:
                broken.append(field_file.name)
            elif state:
                pending.append((model, obj.pk, field_name, share, field_file.name))
    return pending, broken


def _optimize_one(model, pk, field_name, share, old_name):
    obj = model.objects.get(pk=pk)
    field_file = getattr(obj, field_name)
    if field_file.name != old_name:
        return []  # changed since the scan (new upload, or a second click)

    if old_name.lower().endswith(".png"):
        with field_file.storage.open(old_name, "rb") as fh:
            optimized = optimize_image_file(fh)
        if optimized is not None:
            # Saved under a new name; the old PNG stays until cleanup.
            field_file.save(optimized.name, optimized, save=False)

    errors = generate_responsive_variants(getattr(obj, field_name), share=share)
    if errors:
        return errors  # database untouched: the site keeps using the old file

    # Saved even when the name is unchanged: the signals clear the cached API
    # responses and product pages so they pick up the new sizes.
    obj.save(update_fields=[field_name])
    return []


def optimize(time_budget=None):
    """Optimize pending images, stopping after `time_budget` seconds so a web
    request stays under the server's timeout.

    Returns (done, remaining, errors).
    """
    started = time.monotonic()
    pending, _broken = scan()
    done, errors = 0, []
    for index, item in enumerate(pending):
        if time_budget is not None and index and time.monotonic() - started > time_budget:
            break
        try:
            item_errors = _optimize_one(*item)
        except Exception as exc:
            item_errors = [f"{item[4]}: {exc}"]
        if item_errors:
            errors.extend(item_errors)
        else:
            done += 1
    return done, len(pending) - done, errors


def _referenced_names():
    """Every media file some row points at, across all apps, plus the derived
    files that belong to those images."""
    names = set()
    media_marker = "/media/"
    for model in apps.get_models():
        for field in model._meta.get_fields():
            if not getattr(field, "concrete", False) or field.is_relation:
                continue
            if isinstance(field, models.FileField):
                for name in model._default_manager.values_list(field.name, flat=True):
                    if name:
                        names.add(name)
            elif isinstance(field, (models.CharField, models.TextField)):
                # Links pasted by hand into a URL or text field.
                rows = model._default_manager.filter(**{f"{field.name}__contains": media_marker})
                for text in rows.values_list(field.name, flat=True):
                    for part in text.split(media_marker)[1:]:
                        # Cut at the end of the link first, then decode, so an
                        # encoded space (%20) doesn't cut the name short.
                        link = re.split(r"""["'?#<>\s]""", part, maxsplit=1)[0]
                        if link:
                            names.add(unquote(link.rstrip(").,")))

    derived = set()
    for model, field_name, share in IMAGE_FIELDS:
        for name in model.objects.exclude(**{field_name: ""}).values_list(field_name, flat=True):
            if not name:
                continue
            # 10**9: keep every size, whatever the image's real width.
            derived.update(variant_names(name, 10**9, share=False))
            if share:
                derived.add(share_image_name(name))
    return names | derived


def find_orphans():
    """[(relative name, size in bytes)] for files nothing refers to."""
    root = str(settings.MEDIA_ROOT)
    referenced = _referenced_names()
    if not referenced:
        return []  # an empty database must never mean "delete everything"
    newest_allowed = time.time() - MIN_ORPHAN_AGE_SECONDS
    orphans = []
    for folder, _dirs, files in os.walk(root):
        for filename in files:
            path = os.path.join(folder, filename)
            name = os.path.relpath(path, root).replace(os.sep, "/")
            if name in referenced or not filename.lower().endswith(CLEANABLE_EXTENSIONS):
                continue
            info = os.stat(path)
            if info.st_mtime <= newest_allowed:
                orphans.append((name, info.st_size))
    return sorted(orphans)


def delete_orphans():
    """Delete unused files. Returns (count, bytes freed)."""
    pending, _broken = scan()
    if pending:
        raise RuntimeError("Optimize all images before deleting unused files.")
    count = freed = 0
    for name, size in find_orphans():
        os.remove(os.path.join(str(settings.MEDIA_ROOT), name))
        count += 1
        freed += size
    return count, freed
