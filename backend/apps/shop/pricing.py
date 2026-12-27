"""Price of one size/color choice. Mirrored by `priceFor` in
frontend-nextjs/lib/product.js — keep the two rules the same.
"""


def resolve_price(product, size=None, color=None):
    """Return the unit price for a size name / color name.

    The most specific matching row wins: size + color, then size, then color.
    With no matching row it is `product.price`.
    """
    best_price, best_score = product.price, 0
    for row in product.variant_prices.select_related("size", "color"):
        if row.size and row.size.name != size:
            continue
        if row.color and row.color.name_ar != color:
            continue
        score = (2 if row.size else 0) + (1 if row.color else 0)
        if score > best_score:
            best_price, best_score = row.price, score
    return best_price
