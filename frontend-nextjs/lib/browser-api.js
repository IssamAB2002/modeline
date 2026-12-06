const API_PATH = process.env.NEXT_PUBLIC_DJANGO_API_PATH || "/api";
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function apiUrl(path) {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new TypeError("Django API paths must be relative paths beginning with one slash.");
  }
  return `${API_PATH.replace(/\/+$/, "")}${path}`;
}

export function getCookie(name) {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const item = document.cookie.split(";").map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : null;
}

export async function ensureCsrf() {
  if (getCookie("csrftoken")) return;
  const response = await fetch(apiUrl("/csrf/"), {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Could not initialize Django CSRF token (${response.status}).`);
}

/** Browser requests stay on the configured public path and include Django cookies. */
export async function djangoFetch(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers);
  let body = options.body;

  if (MUTATING_METHODS.has(method)) {
    await ensureCsrf();
    const token = getCookie("csrftoken");
    if (!token) throw new Error("Django did not provide a CSRF cookie.");
    headers.set("X-CSRFToken", token);
    if (body != null && typeof body === "object" && !(body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(body);
    }
  }

  return fetch(apiUrl(path), {
    ...options,
    method,
    body,
    headers,
    credentials: "include",
  });
}

export async function djangoJson(path, options) {
  const response = await djangoFetch(path, options);
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.detail || data?.error || `Django API returned ${response.status}.`;
    const error = new Error(detail);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}
