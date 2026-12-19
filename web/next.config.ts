import type { NextConfig } from "next";

/** Versión de la app (nombre de las cachés del service worker): commit en Vercel o marca de tiempo del build. */
const VERSION_APP = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? Date.now().toString(36);

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_VERSION_APP: process.env.NEXT_PUBLIC_VERSION_APP ?? VERSION_APP },
  // Cache Components: datos dinámicos por defecto; las lecturas van dentro de <Suspense>
  // y las de estadísticas se cachean con `use cache` + cacheLife (src/lib/data/cache.ts).
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  /*
   * Perfiles de caché (segundos). Equivalen a ISR:
   *  · estadisticas: fichas, tendencias y jornadas sin partidos pendientes (revalida cada 10 min).
   *  · jornada: jornada de hoy con partidos por jugar y partidos "vivos" (revalida cada 2 min).
   *  · catalogo: búsqueda y sitemap (revalida cada hora).
   */
  cacheLife: {
    estadisticas: { stale: 300, revalidate: 600, expire: 86_400 },
    jornada: { stale: 60, revalidate: 120, expire: 3_600 },
    catalogo: { stale: 300, revalidate: 3_600, expire: 86_400 },
  },
  async headers() {
    return [
      {
        // El service worker no debe quedarse en la caché HTTP: así las versiones nuevas llegan al momento.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
