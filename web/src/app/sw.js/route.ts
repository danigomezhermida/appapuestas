import { codigoServiceWorker } from "@/lib/pwa/service-worker";

/**
 * /sw.js generado en el build con la versión de la app (cambia en cada despliegue y así
 * invalida las cachés del service worker anterior). Cabeceras no-cache en next.config.ts.
 */
export function GET() {
  return new Response(codigoServiceWorker(process.env.NEXT_PUBLIC_VERSION_APP ?? "dev"), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
