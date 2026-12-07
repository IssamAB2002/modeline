import io
import os
from urllib.parse import urlsplit

from django.core.cache import cache
from django.core.files.base import ContentFile
from django.core.exceptions import ValidationError
from PIL import Image, ImageOps

# Longest edge for stored product images — plenty for a full-bleed zoom on any
# screen while cutting typical 12MP phone photos (4000px+) down to a sane size.
MAX_IMAGE_DIMENSION = 1600
JPEG_QUALITY = 82
WEBP_QUALITY = 75

# Narrower WebP widths generated alongside the main upload so templates/JS can
# ship a `srcset` instead of always downloading the full 1600px version.
# 160 = gallery thumbnails; 720 = a phone's main photo (about 380 CSS px at
# 1.75-2x). A change here needs the admin "optimize images" tool run again.
RESPONSIVE_WIDTHS = (160, 320, 720, 1024)

# Link-preview image (Facebook, WhatsApp): the whole photo on a square canvas,
# so a tall garment photo is padded instead of cropped.
SHARE_SIZE = 1080
SHARE_BACKGROUND = (250, 246, 238)  # --cream

# Uploaded product videos aren't transcoded, so cap the raw file size to keep
# storage and page load reasonable.
MAX_VIDEO_SIZE_MB = 80

ALLOWED_EXTERNAL_IMAGE_EXTENSIONS = ("jpg", "jpeg", "png", "webp", "avif", "gif")

# Safety-net TTL for the cached PDP HTML — signal-based invalidation (see
# apps/shop/signals.py) handles the real-time case, so this only bounds how
# stale a page can get if an invalidation path is ever missed.
PDP_CACHE_TTL = 60 * 60 * 6


def pdp_cache_key(product_id):
    return f"pdp:html:{product_id}"


# Safety-net TTL for cached DRF list/detail responses (Phase 3).
API_CACHE_TTL = 60 * 60 * 6


def product_detail_api_cache_key(product_id):
    return f"api:products:detail:{product_id}"


def _cache_version_key(name):
    return f"cacheversion:{name}"


def get_cache_version(name):
    """Version counter for a group of list-view cache keys (e.g. all
    `ProductListView` query-param combinations). Bumping it — instead of
    deleting every individual `?category=...&featured=...` key — is what
    lets a single admin write invalidate every combination at once without
    enumerating them.
    """
    key = _cache_version_key(name)
    version = cache.get(key)
    if version is None:
        version = 1
        cache.set(key, version, timeout=None)
    return version


def bump_cache_version(name):
    key = _cache_version_key(name)
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 2, timeout=None)


def list_cache_key(name, request):
    version = get_cache_version(name)
    return f"api:{name}:list:v{version}:{request.GET.urlencode()}"


def validate_video_file_size(file):
    if file.size > MAX_VIDEO_SIZE_MB * 1024 * 1024:
        raise ValidationError(f"حجم الفيديو يجب ألا يتجاوز {MAX_VIDEO_SIZE_MB} ميجابايت.")


def validate_external_image_url(url):
    """Guard rail for the external image_url/video_thumbnail_url fallback
    fields: they bypass the resize pipeline entirely, so at least make sure
    they point at a plausible image over HTTPS.
    """
    if not url:
        return
    parts = urlsplit(url)
    if parts.scheme != "https":
        raise ValidationError("الرابط يجب أن يبدأ بـ https://")
    ext = os.path.splitext(parts.path)[1].lstrip(".").lower()
    if ext and ext not in ALLOWED_EXTERNAL_IMAGE_EXTENSIONS:
        raise ValidationError("صيغة الصورة غير مدعومة في الرابط الخارجي.")


def has_transparency(img):
    """True only if some pixel is actually see-through, not merely because the
    file has an alpha channel (many opaque phone exports do)."""
    if img.mode not in ("RGBA", "LA", "PA") and "transparency" not in img.info:
        return False
    return img.convert("RGBA").getchannel("A").getextrema()[0] < 255


def optimize_image_file(file, max_dimension=MAX_IMAGE_DIMENSION, quality=JPEG_QUALITY):
    """Resize + recompress an uploaded image to keep product photos fast to
    download. Opaque images become JPEG (a photo saved as PNG is about ten
    times bigger); images with transparency stay PNG. Returns a ContentFile to
    replace the original, or None if the file can't be read as an image or
    would not get smaller (left untouched in that case).
    """
    try:
        file.seek(0, os.SEEK_END)
        original_size = file.tell()
        file.seek(0)
        img = Image.open(file)
        img.load()
    except Exception:
        return None

    # Respects camera orientation tags (common on phone photos) then drops
    # the EXIF block itself, which can otherwise account for many KB.
    img = ImageOps.exif_transpose(img)

    fmt = "PNG" if has_transparency(img) else "JPEG"
    if fmt == "JPEG" and img.mode not in ("RGB", "L"):
        img = img.convert("RGB")

    width, height = img.size
    if max(width, height) > max_dimension:
        ratio = max_dimension / float(max(width, height))
        new_size = (max(1, round(width * ratio)), max(1, round(height * ratio)))
        img = img.resize(new_size, Image.LANCZOS)

    buffer = io.BytesIO()
    if fmt == "JPEG":
        img.save(buffer, format="JPEG", quality=quality, optimize=True, progressive=True)
    else:
        img.save(buffer, format="PNG", optimize=True)
    if buffer.getbuffer().nbytes >= original_size:
        return None

    buffer.seek(0)
    # Basename only: the field's upload_to already supplies the storage
    # directory, so a full path here (e.g. from an already-stored FieldFile)
    # would otherwise get that directory prepended a second time.
    base, _ext = os.path.splitext(os.path.basename(getattr(file, "name", "image")))
    new_name = f"{base}.{'png' if fmt == 'PNG' else 'jpg'}"
    return ContentFile(buffer.read(), name=new_name)


def _save_variant(storage, name, image, fmt, quality):
    """Write a derived file, replacing any old one only after the new bytes
    are fully on disk, so a full volume or a crash never loses a file."""
    buffer = io.BytesIO()
    image.save(buffer, format=fmt, quality=quality, optimize=True)
    path = storage.path(name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temp_path = f"{path}.tmp"
    try:
        with open(temp_path, "wb") as fh:
            fh.write(buffer.getvalue())
        os.replace(temp_path, path)
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)


def variant_names(name, width, share=False):
    """The derived files a stored image of this pixel width should have."""
    base, _ext = os.path.splitext(name)
    names = [f"{base}.webp"]
    names += [f"{base}-{w}w.webp" for w in RESPONSIVE_WIDTHS if w < width]
    if share:
        names.append(f"{base}-share.jpg")
    return names


def share_image_name(name):
    return f"{os.path.splitext(name)[0]}-share.jpg"


def generate_responsive_variants(field_file, share=False):
    """Create the WebP siblings of an already-saved image field so templates/JS
    can build a `srcset` (`<base>-<width>w.webp` plus a full-size
    `<base>.webp`), and with `share` the square link-preview JPEG. Best-effort:
    a failure never breaks the save() that triggered this; it is returned as a
    list of messages for callers that report it.
    """
    if not field_file or not field_file.name:
        return []
    storage = field_file.storage
    try:
        with storage.open(field_file.name, "rb") as fh:
            img = Image.open(fh)
            img.load()
    except Exception as exc:
        return [f"{field_file.name}: {exc}"]

    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA" if has_transparency(img) else "RGB")

    base, _ext = os.path.splitext(field_file.name)
    original_width, original_height = img.size
    errors = []

    def write(name, make_image, fmt, quality):
        # A master that is itself WebP must not be re-encoded over itself.
        if name == field_file.name:
            return
        try:
            _save_variant(storage, name, make_image(), fmt, quality)
        except Exception as exc:
            errors.append(f"{name}: {exc}")

    write(f"{base}.webp", lambda: img, "WEBP", WEBP_QUALITY)

    for width in RESPONSIVE_WIDTHS:
        if width >= original_width:
            continue
        height = max(1, round(original_height * width / original_width))
        write(f"{base}-{width}w.webp", lambda: img.resize((width, height), Image.LANCZOS), "WEBP", WEBP_QUALITY)

    if share:
        def square():
            canvas = Image.new("RGB", (SHARE_SIZE, SHARE_SIZE), SHARE_BACKGROUND)
            fitted = ImageOps.contain(img.convert("RGBA"), (SHARE_SIZE, SHARE_SIZE), Image.LANCZOS)
            offset = ((SHARE_SIZE - fitted.width) // 2, (SHARE_SIZE - fitted.height) // 2)
            canvas.paste(fitted, offset, fitted)
            return canvas

        write(share_image_name(field_file.name), square, "JPEG", JPEG_QUALITY)

    return errors


def get_webp_url(field_file):
    """Return the URL of the full-size WebP sibling of an image field, or
    None if it hasn't been generated (yet)."""
    if not field_file or not field_file.name:
        return None
    storage = field_file.storage
    base, _ext = os.path.splitext(field_file.name)
    webp_name = f"{base}.webp"
    if storage.exists(webp_name):
        return storage.url(webp_name)
    return None


def _image_width(storage, name):
    """Read just the pixel width of a stored image. Image.open() only parses
    the header until something forces a full decode, so this never reads the
    whole file — cheap enough to call once per srcset build.
    """
    try:
        with storage.open(name, "rb") as fh:
            with Image.open(fh) as img:
                return img.size[0]
    except Exception:
        return None


def get_responsive_sources(field_file, widths=RESPONSIVE_WIDTHS):
    """Return {"webp_srcset", "fallback_srcset"} for an image field's
    generated variants, checking storage so a missing/ungenerated variant is
    silently skipped instead of producing a 404 in the `srcset`.

    `fallback_srcset` is always empty: resized JPEG/PNG copies served only
    browsers without WebP, which then get the full-size original instead.
    """
    if not field_file or not field_file.name:
        return None
    storage = field_file.storage
    base, _ext = os.path.splitext(field_file.name)

    webp_entries = []
    for width in widths:
        webp_name = f"{base}-{width}w.webp"
        if storage.exists(webp_name):
            webp_entries.append(f"{storage.url(webp_name)} {width}w")

    full_webp = f"{base}.webp"
    if storage.exists(full_webp):
        # Label with the file's real pixel width, not the MAX_IMAGE_DIMENSION
        # cap — most uploads are narrower than the cap, and a width claim
        # the browser can't trust defeats the point of a srcset: it may
        # pick this "1600w" entry over a correctly-labeled smaller variant
        # that was actually wide enough.
        full_width = _image_width(storage, full_webp) or MAX_IMAGE_DIMENSION
        webp_entries.append(f"{storage.url(full_webp)} {full_width}w")

    if not webp_entries:
        return None
    return {"webp_srcset": ", ".join(webp_entries), "fallback_srcset": ""}
