// API base URL — no trailing slash.
// All Django URLs live under /api/, so this prefix is required.
// Production

// export const API = '/api';

// Local dev
export const API = 'http://127.0.0.1:8000/api';

// Origin for full-page navigations to Django-rendered routes (/product/<id>/).
// Local dev: the static frontend (python -m http.server) and Django run on
// different ports, so links must point at Django directly.
// Production: Caddy reverse-proxies /product/* on the same origin — keep empty.
// export const SITE_ORIGIN = '';

// Local dev
export const SITE_ORIGIN = 'http://127.0.0.1:8000';
