import io
import os
import shutil
import tempfile
import time

from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from PIL import Image

from apps.shop import image_maintenance
from apps.shop.models import Category, Product, ProductImage
from apps.shop.serializers import ProductDetailSerializer


def png_bytes(size=(900, 1600), mode="RGB", color=(180, 30, 30)):
    buffer = io.BytesIO()
    # Noise makes it behave like a photo (a flat colour would be tiny as PNG).
    noise = Image.effect_noise(size, 60).convert("RGB")
    image = Image.blend(Image.new("RGB", size, color), noise, 0.5).convert(mode)
    if mode == "RGBA":
        image.putpixel((0, 0), (0, 0, 0, 0))
    image.save(buffer, format="PNG")
    return buffer.getvalue()


class ImageTests(TestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        override = override_settings(MEDIA_ROOT=self.media, MEDIA_URL="/media/")
        override.enable()
        self.addCleanup(shutil.rmtree, self.media, True)
        self.addCleanup(override.disable)
        self.category = Category.objects.create(name_ar="فئة")
        self.product = Product.objects.create(name_ar="منتج", sku="T1", price=100, category=self.category)

    def path(self, name):
        return os.path.join(self.media, name)

    def age_everything(self):
        old = time.time() - 2 * image_maintenance.MIN_ORPHAN_AGE_SECONDS
        for folder, _dirs, files in os.walk(self.media):
            for name in files:
                os.utime(os.path.join(folder, name), (old, old))

    def legacy_upload(self, name="shop/products/old.png", data=None):
        """A file as the previous code left it: PNG master with old variants."""
        os.makedirs(os.path.dirname(self.path(name)), exist_ok=True)
        base = os.path.splitext(name)[0]
        for variant in (name, f"{base}-640w.png", f"{base}-640w.webp", f"{base}.webp"):
            with open(self.path(variant), "wb") as fh:
                fh.write(data or png_bytes())
        Product.objects.filter(pk=self.product.pk).update(image=name)
        return name

    def test_opaque_png_upload_becomes_jpeg_with_all_sizes(self):
        self.product.image = SimpleUploadedFile("new.png", png_bytes())
        self.product.save()
        name = self.product.image.name
        self.assertTrue(name.endswith(".jpg"), name)
        base = os.path.splitext(name)[0]
        for suffix in (".webp", "-160w.webp", "-320w.webp", "-720w.webp", "-share.jpg"):
            self.assertTrue(os.path.exists(self.path(base + suffix)), suffix)
        self.assertFalse(os.path.exists(self.path(base + "-320w.jpg")))
        with Image.open(self.path(base + "-share.jpg")) as share:
            self.assertEqual(share.size, (1080, 1080))
        self.assertEqual(image_maintenance.scan(), ([], []))

    def test_transparent_png_stays_png(self):
        image = ProductImage.objects.create(
            product=self.product, image=SimpleUploadedFile("t.png", png_bytes(mode="RGBA"))
        )
        self.assertTrue(image.image.name.endswith(".png"))
        self.assertEqual(image_maintenance.scan(), ([], []))

    def test_optimize_converts_old_png_and_deletes_nothing(self):
        old = self.legacy_upload()
        self.assertEqual(image_maintenance.optimize(), (1, 0, []))
        self.product.refresh_from_db()
        self.assertTrue(self.product.image.name.endswith(".jpg"))
        self.assertTrue(os.path.exists(self.path(old)))
        data = ProductDetailSerializer(self.product).data
        self.assertTrue(data["share_image_url"].endswith("-share.jpg"))
        self.assertIn("160w", data["image_webp_srcset"])
        self.assertNotIn("640w", data["image_webp_srcset"])
        self.assertIsNone(data["image_fallback_srcset"])

    def test_failed_write_keeps_database_and_files(self):
        old = self.legacy_upload()
        # A directory where a variant must go makes that one write fail.
        os.mkdir(self.path("shop/products/old-160w.webp.tmp"))
        done, remaining, errors = image_maintenance.optimize()
        self.assertEqual((done, remaining), (0, 1))
        self.assertTrue(errors)
        self.product.refresh_from_db()
        self.assertEqual(self.product.image.name, old)
        self.assertTrue(os.path.exists(self.path("shop/products/old.webp")))

    def test_cleanup_is_locked_while_images_are_pending(self):
        self.legacy_upload()
        with self.assertRaises(RuntimeError):
            image_maintenance.delete_orphans()

    def test_cleanup_deletes_only_unused_files(self):
        old = self.legacy_upload()
        image_maintenance.optimize()
        self.product.refresh_from_db()

        linked = "shop/products/linked by hand.jpg"
        for name in (linked, "shop/products/nobody.png", "shop/products/videos/gone.mp4", "notes.txt"):
            os.makedirs(os.path.dirname(self.path(name)), exist_ok=True)
            with open(self.path(name), "wb") as fh:
                fh.write(b"x")
        Category.objects.filter(pk=self.category.pk).update(
            meta_description="https://api.example.com/media/shop/products/linked%20by%20hand.jpg"
        )
        fresh = "shop/products/just-uploaded.jpg"
        self.age_everything()
        with open(self.path(fresh), "wb") as fh:
            fh.write(b"x")

        orphans = {name for name, _size in image_maintenance.find_orphans()}
        # old.webp is not here: the new old.jpg reuses it.
        self.assertEqual(orphans, {
            old, "shop/products/old-640w.png", "shop/products/old-640w.webp",
            "shop/products/nobody.png", "shop/products/videos/gone.mp4",
        })

        count, _freed = image_maintenance.delete_orphans()
        self.assertEqual(count, len(orphans))
        for name in (self.product.image.name, fresh, "notes.txt"):
            self.assertTrue(os.path.exists(self.path(name)), name)
        self.assertEqual(image_maintenance.scan(), ([], []))

    def test_admin_page_previews_then_optimizes(self):
        self.legacy_upload()
        url = reverse("admin:shop_product_optimize_images")
        self.client.force_login(User.objects.create_user("staff", password="x", is_staff=True))
        self.assertEqual(self.client.get(url).status_code, 403)

        self.client.force_login(User.objects.create_superuser("boss", "b@example.com", "x"))
        self.assertContains(self.client.get(url), "shop/products/old.png")
        self.assertContains(self.client.get(reverse("admin:shop_product_changelist")), url)
        self.assertEqual(self.client.post(url, {"action": "optimize"}).status_code, 302)
        self.assertEqual(image_maintenance.scan(), ([], []))
