"""Price of one size/color choice. Mirrored by `priceFor` in
frontend-nextjs/lib/product.js — keep the two rules the same.
"""


def resolve_price(product, size=None, color=None):
    """Return the unit price for a size name / color name.

    The most specific matching row wins: size + color, then size, then color.
    With no matching row it is `product.price`.
    """
    row = _best_row(product.variant_prices.select_related("size", "color"), size, color)
    return row.price if row else product.price


def from_price(product):
    """(price, old_price) of the cheapest choice: what the product page shows
    before a size or color is picked (`priceFor` in the frontend).

    Reads `.all()`, so prefetch sizes, colors and variant_prices (with their
    size and color) when calling it for many products.
    """
    sizes = [size.name for size in product.sizes.all()] or [None]
    colors = [color.name_ar for color in product.colors.all()] or [None]
    rows = list(product.variant_prices.all())
    options = [_best_row(rows, size, color) or product for size in sizes for color in colors]
    cheapest = min(options, key=lambda option: option.price)
    return cheapest.price, cheapest.old_price


def _best_row(rows, size, color):
    best, best_score = None, 0
    for row in rows:
        if row.size and row.size.name != size:
            continue
        if row.color and row.color.name_ar != color:
            continue
        score = (2 if row.size else 0) + (1 if row.color else 0)
        if score > best_score:
            best, best_score = row, score
    return best
