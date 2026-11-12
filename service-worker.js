const CACHE_NAME = "grandmaster-hub-v1";
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/index.html",
  "/styles/index.css",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
  "/icons/icon-192x192-maskable.png"
];

// API routes that should NEVER be cached - network only
const API_PREFIXES = ["/api", "/auth"];

// Install event: precache the app shell only
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_SHELL);
    })
  );
  // Wait for active service worker to finish claiming clients
  self.skipWaiting();
});

// Activate event: delete old caches, claim clients
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            return caches.delete(name);
          }
        })
      );
    })
  );
  // Take control of all pages immediately
  self.clients.claim();
});

// Fetch event: app shell from cache, API/network-only
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Skip caching for API/auth routes - network only
  let isAPIRoute = false;
  for (const prefix of API_PREFIXES) {
    if (url.pathname.startsWith(prefix)) {
      isAPIRoute = true;
      break;
    }
  }

  if (isAPIRoute) {
    // Network-only for API/auth - no caching
    event.respondWith(fetch(event.request));
    return;
  }

  // For app shell routes: cache-first with navigation fallback
  if (url.pathname === "/" || url.pathname.startsWith("/")) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        // Fallback to network, then cache the result
        return fetch(event.request).then((networkResponse) => {
          // Don't cache non-HTML responses
          if (networkResponse.headers.get("content-type").includes("text/html")) {
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, networkResponse.clone());
            });
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // For other assets (css, js, images): cache-first
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).then((networkResponse) => {
        return networkResponse;
      });
    })
  );
});

// Message event: listen for update checks from the UI
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "skipWaiting") {
    self.skipWaiting();
  }
});