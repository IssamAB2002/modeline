"""
Management command: python manage.py optimize_product_images

Command-line version of the admin "optimize images" page: converts opaque PNG
photos to JPEG and creates the WebP sizes and link-preview images. New uploads
get these automatically; this is for files uploaded earlier. It deletes
nothing unless --delete-unused is given.
"""

from django.core.management.base import BaseCommand

from apps.shop.image_maintenance import delete_orphans, optimize


class Command(BaseCommand):
    help = "Optimize already-uploaded images; optionally delete unused media files."

    def add_arguments(self, parser):
        parser.add_argument(
            "--delete-unused",
            action="store_true",
            help="After optimizing, delete media files that nothing refers to.",
        )

    def handle(self, *args, **options):
        done, remaining, errors = optimize()
        for error in errors:
            self.stderr.write(error)
        self.stdout.write(self.style.SUCCESS(f"Optimized {done} image(s); {remaining} left."))

        if options["delete_unused"]:
            count, freed = delete_orphans()
            self.stdout.write(self.style.SUCCESS(
                f"Deleted {count} unused file(s), {freed / 1024 / 1024:.1f} MB."
            ))
