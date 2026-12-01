const ORIGIN = "https://blog.xiaomingclassmate.com";
const FALLBACK = "https://xiaomingclassmate2026.github.io";
const TIMEOUT_MS = 8000;

function target(base, requestUrl) {
  const url = new URL(requestUrl);
  return base + url.pathname + url.search;
}

async function fetchUpstream(url, request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const upstream = new URL(url);
  const path = upstream.pathname;
  const serviceWorker = path === "/service-worker.js";
  const cacheable = !serviceWorker && !/^\/(?:admin|f1s3|cdn-cgi)(?:\/|$)/.test(path);
  const frpArticle = upstream.origin === ORIGIN && path === "/posts/11235/"
    && (request.method === "GET" || request.method === "HEAD");
  // Match the 30-minute Caddy CDN policy for successful frp article responses.
  const cacheTtlByStatus = frpArticle
    ? { "200": 1800, "201-399": 600, "400-599": -1 }
    : { "200-399": 600, "400-599": -1 };

  try {
    const response = await fetch(url, {
      method: request.method,
      headers: request.headers,
      redirect: "follow",
      signal: controller.signal,
      ...(serviceWorker ? { cache: "no-store" } : { cf: cacheable
        ? { cacheEverything: true, cacheTtlByStatus }
        : { cacheEverything: false } }),
    });
    if (!serviceWorker) return response;
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request) {
    let primary;

    try {
      primary = await fetchUpstream(target(ORIGIN, request.url), request);
      if (primary.status < 500) return primary;
    } catch {
      // The fallback below handles origin timeouts and connection failures.
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return primary || new Response("Service unavailable", { status: 503 });
    }

    try {
      const fallback = await fetchUpstream(target(FALLBACK, request.url), request);
      const headers = new Headers(fallback.headers);
      headers.set("x-blog-failover", "github-pages");
      return new Response(fallback.body, {
        status: fallback.status,
        statusText: fallback.statusText,
        headers,
      });
    } catch {
      return primary || new Response("Service unavailable", { status: 503 });
    }
  },
};
