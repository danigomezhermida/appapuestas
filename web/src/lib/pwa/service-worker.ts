/**
 * Código del service worker (servido en /sw.js por src/app/sw.js/route.ts).
 *
 * Estrategias:
 *  · Instalación: precachea el "app shell" (/, /offline, /seguimiento, /seguimiento/banca,
 *    manifiesto e iconos) y los recursos /_next/static que esas páginas referencian.
 *  · /_next/static, /icons, fuentes → cache-first (ficheros con hash, inmutables).
 *  · Navegaciones (HTML) → network-first con timeout; si falla, la copia en caché de esa URL
 *    y, si no hay, la página /offline.
 *  · GET /api/* (datos) → network-first con copia en caché como respaldo sin conexión.
 *  · Peticiones RSC de Next (navegación cliente) y otros orígenes (Supabase) → red directa.
 *  · Al activar se borran las cachés de versiones anteriores.
 */

export const RUTAS_SHELL = ["/", "/offline", "/seguimiento", "/seguimiento/banca"] as const;
export const RECURSOS_SHELL = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-192.png",
  "/apple-touch-icon.png",
] as const;

/** Genera el código JS del service worker para una versión de la app. */
export function codigoServiceWorker(version: string): string {
  const v = JSON.stringify(version);
  return `/* Fútbol Valor · service worker · versión ${version.replace(/\*\//g, "")} */
"use strict";
const VERSION = ${v};
const CACHE_SHELL = "fv-shell-" + VERSION;
const CACHE_ESTATICOS = "fv-estaticos-" + VERSION;
const CACHE_PAGINAS = "fv-paginas-" + VERSION;
const CACHE_DATOS = "fv-datos-" + VERSION;
const CACHES_ACTUALES = [CACHE_SHELL, CACHE_ESTATICOS, CACHE_PAGINAS, CACHE_DATOS];
const RUTAS_SHELL = ${JSON.stringify(RUTAS_SHELL)};
const RECURSOS_SHELL = ${JSON.stringify(RECURSOS_SHELL)};
const MAX_PAGINAS = 40;
const MAX_DATOS = 60;
const TIMEOUT_RED_MS = 6000;

/** URLs /_next/static/... referenciadas por un HTML (scripts, CSS, fuentes precargadas). */
function recursosDeHtml(html) {
  const res = new Set();
  const re = /(?:src|href)="(\\/_next\\/static\\/[^"]+)"/g;
  let m;
  while ((m = re.exec(html))) res.add(m[1].replace(/&amp;/g, "&"));
  return [...res];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(CACHE_SHELL);
      const estaticos = await caches.open(CACHE_ESTATICOS);
      await Promise.all(
        RECURSOS_SHELL.map((u) => shell.add(new Request(u, { cache: "reload" })).catch(() => undefined)),
      );
      for (const ruta of RUTAS_SHELL) {
        try {
          const res = await fetch(new Request(ruta, { cache: "reload", credentials: "same-origin" }));
          if (!res.ok) continue;
          await shell.put(ruta, res.clone());
          const html = await res.text();
          await Promise.all(recursosDeHtml(html).map((u) => estaticos.add(u).catch(() => undefined)));
        } catch (e) {
          /* sin red durante la instalación: se cacheará en la primera visita */
        }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const claves = await caches.keys();
      await Promise.all(claves.filter((k) => k.startsWith("fv-") && !CACHES_ACTUALES.includes(k)).map((k) => caches.delete(k)));
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => undefined);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

async function recortar(nombre, max) {
  const cache = await caches.open(nombre);
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - max; i++) await cache.delete(claves[i]);
}

function conTimeout(promesa, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promesa.then(
      (r) => {
        clearTimeout(t);
        resolve(r);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_ESTATICOS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone()).catch(() => undefined);
  return res;
}

async function navegacion(event) {
  const request = event.request;
  try {
    const preload = event.preloadResponse ? await event.preloadResponse : undefined;
    const res = preload || (await conTimeout(fetch(request), TIMEOUT_RED_MS));
    if (res.ok && res.type === "basic") {
      const copia = res.clone();
      event.waitUntil(
        caches
          .open(CACHE_PAGINAS)
          .then((c) => c.put(request, copia))
          .then(() => recortar(CACHE_PAGINAS, MAX_PAGINAS))
          .catch(() => undefined),
      );
    }
    return res;
  } catch (e) {
    const url = new URL(request.url);
    const enCache =
      (await caches.match(request, { cacheName: CACHE_PAGINAS })) ||
      (await caches.match(url.pathname, { cacheName: CACHE_SHELL })) ||
      (await caches.match(request, { cacheName: CACHE_PAGINAS, ignoreSearch: true }));
    if (enCache) return enCache;
    const offline = await caches.match("/offline", { cacheName: CACHE_SHELL });
    return offline || new Response("Sin conexión", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

async function datos(event) {
  const request = event.request;
  try {
    const res = await conTimeout(fetch(request), TIMEOUT_RED_MS);
    if (res.ok) {
      const copia = res.clone();
      event.waitUntil(
        caches
          .open(CACHE_DATOS)
          .then((c) => c.put(request, copia))
          .then(() => recortar(CACHE_DATOS, MAX_DATOS))
          .catch(() => undefined),
      );
    }
    return res;
  } catch (e) {
    const hit = await caches.match(request, { cacheName: CACHE_DATOS });
    if (hit) return hit;
    return new Response(JSON.stringify({ error: "Sin conexión." }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE_SHELL);
  const hit = await cache.match(event.request);
  const red = fetch(event.request)
    .then((res) => {
      if (res.ok) cache.put(event.request, res.clone()).catch(() => undefined);
      return res;
    })
    .catch(() => undefined);
  if (hit) {
    event.waitUntil(red);
    return hit;
  }
  return (await red) || new Response("", { status: 504 });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Navegación cliente de Next (RSC): dejar pasar; si falla, Next hace navegación completa.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;
  if (url.pathname === "/sw.js") return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || /\\.(?:woff2?|ttf)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(navegacion(event));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(datos(event));
    return;
  }
  if (url.pathname.startsWith("/_next/")) return;
  event.respondWith(staleWhileRevalidate(event));
});
`;
}
