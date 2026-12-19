import type { MetadataRoute } from "next";
import { entradasSitemap } from "@/lib/data/cache";
import { urlSitio } from "@/lib/sitio";

/**
 * Sitemap: secciones públicas + fichas de equipos, jugadores activos y partidos de ±7 días.
 * Se cachea (perfil `catalogo`, 1 h). Rutas personales (seguimiento, cuenta) excluidas.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = urlSitio();
  const u = (ruta: string) => new URL(ruta, base).toString();
  const e = await entradasSitemap();
  const ahora = new Date(e.ahora);
  return [
    { url: u("/"), lastModified: ahora, changeFrequency: "hourly", priority: 1 },
    { url: u("/tendencias"), lastModified: ahora, changeFrequency: "hourly", priority: 0.9 },
    { url: u("/buscar"), changeFrequency: "monthly", priority: 0.3 },
    ...e.partidos.map((p) => ({ url: u(`/partido/${p.id}`), lastModified: ahora, changeFrequency: "hourly" as const, priority: 0.8 })),
    ...e.equipos.map((id) => ({ url: u(`/equipo/${id}`), lastModified: ahora, changeFrequency: "daily" as const, priority: 0.7 })),
    ...e.jugadores.map((id) => ({ url: u(`/jugador/${id}`), lastModified: ahora, changeFrequency: "daily" as const, priority: 0.6 })),
  ];
}
