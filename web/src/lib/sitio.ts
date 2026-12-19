/**
 * Datos públicos del sitio: URL canónica y metadatos comunes (OpenGraph/Twitter) por página.
 */
import type { Metadata } from "next";
import { NOMBRE_APP } from "./navegacion";

export const DESCRIPCION_APP =
  "Estadísticas de fútbol de 7 ligas (jugadores, equipos, árbitros), tendencias, seguimiento de líneas y calculadora de valor con tu propia cuota. Estimaciones estadísticas, no garantías. +18.";

export const COLOR_TEMA = "#0a0c10";

/**
 * URL pública del sitio. Orden: NEXT_PUBLIC_SITE_URL → dominio de producción de Vercel →
 * URL del despliegue de Vercel → localhost.
 */
export function urlSitio(env: Record<string, string | undefined> = process.env): URL {
  const candidatos = [env.NEXT_PUBLIC_SITE_URL, env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_URL];
  for (const c of candidatos) {
    const v = c?.trim();
    if (!v) continue;
    try {
      return new URL(/^https?:\/\//.test(v) ? v : `https://${v}`);
    } catch {
      /* siguiente */
    }
  }
  return new URL(`http://localhost:${env.PORT ?? 3000}`);
}

export interface OpcionesMeta {
  titulo: string;
  descripcion?: string;
  /** Ruta canónica (sin query), p. ej. "/jugador/12". */
  ruta: string;
  /** No indexar (páginas personales o de error). */
  noIndex?: boolean;
  /**
   * Título absoluto «titulo · App». Necesario en `app/page.tsx`: la plantilla `%s · App` del
   * layout raíz no se aplica a una página del mismo segmento.
   */
  absoluto?: boolean;
}

/** Metadatos de página con OpenGraph y Twitter coherentes (el título usa la plantilla del layout). */
export function metaPagina({ titulo, descripcion = DESCRIPCION_APP, ruta, noIndex = false, absoluto = false }: OpcionesMeta): Metadata {
  const tituloCompleto = `${titulo} · ${NOMBRE_APP}`;
  return {
    title: absoluto ? { absolute: tituloCompleto } : titulo,
    description: descripcion,
    alternates: { canonical: ruta },
    openGraph: {
      type: "website",
      locale: "es_ES",
      siteName: NOMBRE_APP,
      title: tituloCompleto,
      description: descripcion,
      url: ruta,
      images: [{ url: "/og.png", width: 1200, height: 630, alt: `${NOMBRE_APP} · estadísticas y análisis de valor en fútbol` }],
    },
    twitter: { card: "summary_large_image", title: tituloCompleto, description: descripcion, images: ["/og.png"] },
    ...(noIndex ? { robots: { index: false, follow: true } } : {}),
  };
}
