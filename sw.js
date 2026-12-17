/* AeroAxis 手机网页版 Service Worker
 * 在线时优先取最新版本；断网时回退到已缓存的应用外壳与已看过的图片。
 * 应用外壳缓存随构建内容的哈希变化；已看过的图片放在独立运行期缓存里，
 * 升级代码时不会把用户已经缓存的图片一起丢掉。
 * 构建脚本 tools/build_web.py 会自动改写下面的 VERSION。
 */
const VERSION = "v1-d7da88e389";
const CACHE_PREFIX = "aeroaxis-";
const SHELL_CACHE = `${CACHE_PREFIX}shell-${VERSION}`;
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-v1`;

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon.ico",
  "./css/app.css",
  "./js/main.js",
  "./js/app.js",
  "./js/data.js",
  "./js/ui.js",
  "./js/map.js",
  "./js/scoring.js",
  "./js/sampling.js",
  "./js/player.js",
  "./js/geo.js",
  "./js/store.js",
  "./js/flavor.js",
  "./js/playtime.js",
  "./vendor/leaflet/leaflet.js",
  "./vendor/leaflet/leaflet.css",
  "./vendor/leaflet/images/layers.png",
  "./vendor/leaflet/images/layers-2x.png",
  "./vendor/leaflet/images/marker-icon.png",
  "./vendor/leaflet/images/marker-icon-2x.png",
  "./vendor/leaflet/images/marker-shadow.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/logo.png",
  "./data/aircraft.json",
  "./data/airlines.json",
  "./data/countries.json",
  "./data/countries.meta.json",
  "./data/meta.json",
  "./sfx/best.wav",
  "./sfx/click.wav",
  "./sfx/exact.wav",
  "./sfx/page.wav",
  "./sfx/partial.wav",
  "./sfx/rankup.wav",
  "./sfx/wrong.wav",
  "./logos/brands/airbus.png",
  "./logos/brands/boeing.png",
  "./logos/brands/mcdonnell-douglas.png",
  "./logos/brands/douglas.png",
  "./logos/brands/tupolev.png",
  "./logos/brands/atr.png",
  "./logos/brands/embraer.png",
  "./logos/brands/bombardier.png",
  "./logos/brands/de-havilland-canada.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await cache.addAll(APP_SHELL);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, RUNTIME_CACHE]);
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && !keep.has(key))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (fallbackUrl) {
      const fallback = await cache.match(fallbackUrl);
      if (fallback) return fallback;
    }
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const runtime = await caches.open(RUNTIME_CACHE);
  const cached = await caches.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        runtime.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);
  if (cached) {
    network.catch(() => {});
    return cached;
  }
  const response = await network;
  if (response) return response;
  return new Response("Offline", { status: 503, statusText: "Offline" });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try {
    url = new URL(request.url);
  } catch (error) {
    return;
  }
  if (url.origin !== self.location.origin) return; // 地图瓦片等跨域请求直接走网络

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, "./index.html"));
    return;
  }

  const path = url.pathname;
  const isImage =
    path.includes("/img/") ||
    path.includes("/logos/") ||
    path.includes("/flags/") ||
    path.includes("/sfx/") ||
    path.endsWith(".png") ||
    path.endsWith(".jpg") ||
    path.endsWith(".webp") ||
    path.endsWith(".wav");
  if (isImage) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // 代码、样式与数据：在线优先拿最新版，离线回退缓存。
  event.respondWith(networkFirst(request));
});
