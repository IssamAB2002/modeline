# Ported storefront CSS

These files were ported from `static-frontend/css/` (Phase 1 of `NEXTJS_DESIGN_PARITY_PLAN.md`).
They are now the source of truth for the Next.js design, and the components output the static
site's class names. All files are loaded globally from `app/globals.css`, inside the `legacy`
cascade layer. That layer sits above Tailwind's theme and below its utilities, so the brand reset
applies and Tailwind utility classes can still override it when needed. Tailwind's preflight is
**not** loaded, so the static reset (`* { margin:0; padding:0; font-weight:700 }`) is the only reset.

## Changes made during the port

| Change | Why |
|---|---|
| `'IBM Plex Sans Arabic'` → `var(--font-plex)`, `'Lateef'` → `var(--font-lateef)` | Fonts are self-hosted by `next/font` (see `lib/fonts.js`, `lib/gadget-font.js`) |
| Product rating, review, star-picker and `.test-stars` rules removed | Ratings and reviews are removed from the storefront (plan §1b). `.review-card` stays for store testimonials |
| About rating summary and review form rules removed | Testimonials stay without stars or a public form (plan §4 Q7 = b) |
| `body.gadget-theme` → `.gadget-theme` | The gadget theme class is on a wrapper `<div>`, because `<body>` belongs to the root layout |
| `.form-group` / `.form-label` (cart) scoped under `.page-cart`, `.page-product`, `.gadget-theme` | cart.css defined them globally, which changed the Contact form's spacing once all CSS loads together |
| `.form-group` / `.form-label` (contact) and `.section-empty-msg` (home, shop, about, contact) scoped under `.page-<name>` | These selectors have different values per page, and every page's CSS is now loaded at once |
| product.css `nav`, `#topbar`, `#footer-container footer` → `.page-product nav` / `.page-product .topbar` / `.page-product footer` | These overrides were global on the static product page. The classic product route wraps its chrome in `.page-product` |
| `#topbar`, `#nav-container`, `#footer-container` min-height reservations removed | They reserved space for chrome filled in by JS. The chrome is server-rendered now |
| Added `.reviews-intro--text-only` (about.css) | The About reviews intro was two columns: text + review form. With the form removed, the text is one centred column |
| Added `.cart-item--no-img` (cart.css) | The order page (new, no static equivalent) reuses the cart panels; its rows have no image |
| Added `.gadget-footer` bottom padding at ≤ 820px (product-gadget.css §3) | The fixed sticky order bar covered the gadget footer on phones. Classic product pages already reserved this space |
| Added `.nav-shell { position: sticky; top: 0; z-index: 100 }` (main.css §4) | In static, `<nav>` is sticky but sits inside a `.nav-shell` of the same height, so it never stuck. The plan asks for a sticky header (#11) |

Each page's root element needs its wrapper class: `.page-home`, `.page-shop`, `.page-about`,
`.page-contact`, `.page-cart`, `.page-product` (classic product). Gadget products use `.gadget-theme`.
