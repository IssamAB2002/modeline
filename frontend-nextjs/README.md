# Modeline Next.js storefront

This is the new, independent storefront app. The existing static storefront remains available in `../static-frontend` and through the current Caddy setup while migration work proceeds. This app does not change Django or production routing.

## Run locally

```sh
npm install
npm run dev
```

Open `http://localhost:3000`. Build and serve with `npm run build` and `npm run start`.

## Django API origins

The app has two distinct API settings, because server-side rendering and browser requests use different network paths:

- `DJANGO_API_BASE_URL` is the private server-side Django origin used by future Next.js server components and data helpers. Set it to the origin reachable from the Next.js runtime, such as `https://api.modeline.store` in production or the Django service URL in a private deployment network. Do not expose it with a `NEXT_PUBLIC_` prefix or put secrets in it.
- `NEXT_PUBLIC_DJANGO_API_PATH` is the browser-facing API base path. Keep it as `/api` when the public Caddy proxy routes same-origin `/api/*` requests to Django. Browser mutations will use this path so same-origin cookies and CSRF behavior can be preserved.
- `NEXT_PUBLIC_SITE_URL` is the public canonical origin for generated metadata, currently `https://modeline.store`.

Copy `.env.example` to `.env.local` for local overrides.

## Production routing

`Dockerfile.nextjs` builds a standalone Node.js image. The production Compose stack runs it as `nextjs` on the internal network; Caddy sends public page requests there and retains Django handling for `/api/`, `/admin/`, `/static/`, and `/media/`. Caddy also keeps the previous `/css/`, `/js/`, and `/assets/` files available during migration.

The Railway Caddy configuration expects `BACKEND_URL` and `NEXTJS_URL` to point to the separately deployed Django and Next.js services. Set `DJANGO_API_BASE_URL` on the Next.js service to an internal Django address. Build the Next.js service with `NEXT_PUBLIC_SITE_URL=https://modeline.store` and `NEXT_PUBLIC_DJANGO_API_PATH=/api`; public values are embedded at build time.

Legacy `/index.html`, `/home.html`, `/shop.html`, `/cart.html`, `/about.html`, and `/contact.html` URLs permanently redirect to their App Router equivalents. `/product/<id>/` is served by the existing Next.js product route. Caddy forwards normal host and protocol headers, so Django's `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, and secure-cookie settings must include the public HTTPS host in the production backend configuration.

## Django data access

- Server Components use `lib/server-api.js`, protected by `server-only`. Keep `DJANGO_API_BASE_URL` private and set it to the Django origin without an `/api` suffix. Product lists/details and product reviews use Next.js `no-store` so this layer does not extend freshness for prices or stock; Django retains its own API cache policy. Other public content uses 300-second Next.js revalidation with tags for future targeted invalidation.
- Browser reads and writes use `lib/browser-api.js`. It calls the same-origin `NEXT_PUBLIC_DJANGO_API_PATH`, includes cookies, obtains `/api/csrf/` when needed, and sends `X-CSRFToken` on POST/PUT/PATCH/DELETE. Do not put credentials or the private Django origin in public environment variables.
- `lib/api-contracts.js` documents the response shapes currently consumed. Product lists use DRF pagination (`count`, `next`, `previous`, `results`; default 12 and max 48). `getPageResults` also accepts a plain array for unpaginated lists. API failures preserve the HTTP status and DRF error payload.

## Cart identity and shared state

The browser keeps the existing `bb_cart_id` and `bb_session_key` localStorage keys. The session key is sent only when creating a Django cart; the numeric cart ID identifies subsequent reads and mutations, matching the current storefront behavior. `lib/cart-store.js` exposes the shared client snapshot and cross-tab storage notifications. The server renders the cart badge as zero until hydration; it never guesses a cart from server-side state or creates carts during rendering. After loading or mutating a cart, client code should update its ID and item count through this store. Django remains authoritative for cart lines and totals.

## Phase 3 public routes

- `/` reads homepage settings, trust strips, featured products, and customer reviews from Django and renders the initial content on the server.
- `/shop` reads categories and a paginated product list. Category, name/origin search, and price/rating sorting are available; featured and new filters use Django query parameters. The backend currently does not expose bestseller filtering or general text search, so those controls work within the loaded page only.
- `/about` reads the about settings, principles, and approved reviews.
- `/contact` reads contact information, showrooms, and FAQs. Its form submits to `/api/contact/messages/` through the CSRF-aware browser helper and shows submission feedback.

Public content uses 300-second Next.js revalidation. Product catalogue reads use `no-store` at the Next.js layer. Product detail links target `/product/[id]`, which is part of Phase 4 and has not been migrated yet. The existing storefront and Caddy routing remain untouched.
