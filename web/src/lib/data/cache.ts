/**
 * Lecturas cacheadas para Server Components (Cache Components + `use cache`), equivalente a ISR:
 * la primera petición calcula y guarda el resultado; después se sirve desde la caché y se
 * regenera en segundo plano al pasar `revalidate`.
 *
 * Perfiles (definidos en next.config.ts → cacheLife):
 *   · `estadisticas`  — fichas de jugador/equipo/árbitro, tendencias: revalida cada 10 min.
 *   · `jornada`       — Jornada de hoy con partidos pendientes y fichas de partidos "vivos": 2 min.
 *   · `catalogo`      — búsqueda y sitemap (nombres de jugadores/equipos): 1 h.
 *
 * Las funciones reciben sólo argumentos serializables (forman la clave de caché) y crean la
 * fuente de datos dentro. Devuelven objetos planos.
 */
import { cacheLife } from "next/cache";
import type { FiltrosTendencias } from "../tendencias";
import { cargarPerfilArbitro } from "./arbitro";
import { cargarFichaEquipo } from "./equipo";
import { cargarFichaJugador } from "./ficha";
import { getDataSource } from "./index";
import { cargarJornada, esDiaDePartido, partidoEnVentanaViva } from "./jornada";
import { cargarFichaPartido } from "./partido";
import { cargarTendencias } from "./tendencias";

/** `hoy`: día civil de Madrid resuelto fuera de la caché (clave nueva a medianoche). */
export async function jornadaCacheada(fecha: string | null, hoy: string) {
  "use cache";
  const d = await cargarJornada(getDataSource(), fecha, hoy);
  if (esDiaDePartido(d)) cacheLife("jornada");
  else cacheLife("estadisticas");
  return d;
}

export async function fichaJugadorCacheada(id: number) {
  "use cache";
  cacheLife("estadisticas");
  return cargarFichaJugador(getDataSource(), id);
}

export async function fichaEquipoCacheada(id: number) {
  "use cache";
  cacheLife("estadisticas");
  const ds = getDataSource();
  const d = await cargarFichaEquipo(ds, id);
  return d ? { ...d, ahora: ds.ahora().toISOString() } : null;
}

export async function fichaPartidoCacheada(id: number) {
  "use cache";
  const ds = getDataSource();
  const d = await cargarFichaPartido(ds, id);
  if (d && partidoEnVentanaViva(d.partido, ds.ahora())) cacheLife("jornada");
  else cacheLife("estadisticas");
  return d;
}

export async function perfilArbitroCacheado(id: number, temporada: string | null) {
  "use cache";
  cacheLife("estadisticas");
  return cargarPerfilArbitro(getDataSource(), id, temporada);
}

/**
 * `hoy` (día civil de Madrid) entra en la clave para que el rango de días cambie a medianoche.
 * Quien lo lea debe volver a filtrar con la hora actual los partidos que ya empezaron
 * (`sinPartidosEmpezados`): la entrada puede tener hasta 10 min (o más si está obsoleta).
 */
export async function tendenciasCacheadas(f: FiltrosTendencias, hoy: string) {
  "use cache";
  cacheLife("estadisticas");
  return cargarTendencias(getDataSource(), f, hoy);
}

export async function busquedaCacheada(q: string) {
  "use cache";
  cacheLife("catalogo");
  return getDataSource().buscar(q);
}

export interface EntradasSitemap {
  ahora: string;
  equipos: number[];
  jugadores: number[];
  partidos: { id: number; fecha_utc: string }[];
}

/** Ids para el sitemap: equipos y jugadores activos de las ligas, y partidos de ±7 días. */
export async function entradasSitemap(): Promise<EntradasSitemap> {
  "use cache";
  cacheLife("catalogo");
  const ds = getDataSource();
  const ahora = ds.ahora();
  const ligas = (await ds.getLigas()).filter((l) => l.activa);
  const equipos = (await Promise.all(ligas.map((l) => ds.getEquiposLiga(l.id).catch(() => [])))).flat();
  const jugadores = await ds.getJugadoresEquipos(equipos.map((e) => e.id)).catch(() => []);
  const dia = 24 * 3600_000;
  const partidos = await ds
    .getPartidos({ desde: new Date(ahora.getTime() - 7 * dia).toISOString(), hasta: new Date(ahora.getTime() + 7 * dia).toISOString() })
    .catch(() => []);
  return {
    ahora: ahora.toISOString(),
    equipos: equipos.map((e) => e.id),
    jugadores: jugadores.filter((j) => j.activo).map((j) => j.id),
    partidos: partidos.map((p) => ({ id: p.id, fecha_utc: p.fecha_utc })),
  };
}
