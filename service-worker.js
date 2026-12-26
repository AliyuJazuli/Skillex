importScripts("./js/app-version.js");

const CACHE_NAME = `skillex-shell-${self.SKILLEX_APP_VERSION}`;
const APP_SHELL = [
  "./",
  "./index.html",
  "./browse.html",
  "./skill.html",
  "./dashboard.html",
  "./login.html",
  "./signup.html",
  "./saved-skills.html",
  "./messages.html",
  "./swap.html",
  "./communities.html",
  "./settings.html",
  "./profile.html",
  "./complete-profile.html",
  "./forgot-password.html",
  "./reset-password.html",
  "./about.html",
  "./contact.html",
  "./privacy.html",
  "./terms.html",
  "./css/style.css",
  "./js/navigation.js",
  "./js/script.js",
  "./js/backend.js",
  "./js/data.js",
  "./js/modules/learning-data.js",
  "./js/modules/learning-ui.js",
  "./js/supabase-config.js",
  "./js/theme-init.js",
  "./js/app-lifecycle.js",
  "./js/app-version.js",
  "./js/page-skeleton.js",
  "./site.webmanifest",
  "./assets/skillex-logo.svg",
  "./assets/skillex-icon-32.png",
  "./assets/skillex-icon-180.png",
  "./assets/skillex-icon-192.png",
  "./assets/skillex-icon-512.png",
  "./assets/hydev-logo-tile.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        const results = await Promise.allSettled(APP_SHELL.map((asset) =>
          cache.add(new Request(asset, { cache: "reload" }))
        ));
        const failures = results
          .map((result, index) => ({ result, asset: APP_SHELL[index] }))
          .filter(({ result }) => result.status === "rejected");
        if (failures.length) {
          for (const failure of failures) {
            console.error(`Could not cache offline app resource ${failure.asset}:`, failure.result.reason);
          }
          const criticalFailures = failures.filter(({ asset }) =>
            ["./index.html", "./skill.html", "./css/style.css", "./js/script.js"].includes(asset)
          );
          if (criticalFailures.length) {
            throw new Error("The Skillex offline learning shell could not be cached.");
          }
        }
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith("skillex-shell-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const url = new URL(request.url);
    const cachedPage = await cache.match(url.pathname)
      || await cache.match("./index.html");
    if (cachedPage) return cachedPage;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    fetch(request).then((response) => {
      if (response.ok) return cache.put(request, response);
      return undefined;
    }).catch((error) => console.warn("Offline app resource refresh failed:", error));
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin
    || url.pathname.startsWith("/.netlify/functions/")
    || url.pathname.startsWith("/.netlify/edge-functions/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
  } else if (/\.(?:css|js|png|jpe?g|svg|webp|woff2?|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});
