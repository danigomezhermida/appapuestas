/**
 * Lecturas extra de la Jornada (servidor, cacheadas): medias de los árbitros del día y el
 * próximo día con partidos (para el estado vacío). Sólo leen de la fuente de datos; no
 * cambian la lógica de `lib/data`.
 */
import { cacheLife } from "next/cache";
import { getDataSource } from "@/lib/data";
import { fechaMadrid, rangoDiasMadrid, sumarDias } from "@/lib/fechas";

export interface MediasArbitroDia {
  partidos: number;
  amarillas_pp: number | null;
  tarjetas_pp: number | null;
}

/**
 * Medias de temporada de cada árbitro (clave `${arbitro_id}|${temporada}`). Las claves llegan
 * ordenadas para que la entrada de caché sea estable.
 */
export async function mediasArbitrosCacheadas(claves: string[]): Promise<Record<string, MediasArbitroDia>> {
  "use cache";
  cacheLife("estadisticas");
  const ds = getDataSource();
  const res: Record<string, MediasArbitroDia> = {};
  await Promise.all(
    claves.map(async (k) => {
      const [id, temporada] = k.split("|");
      const v = await ds.getArbitroTemporada(Number(id), temporada).catch(() => null);
      if (v && v.partidos > 0) res[k] = { partidos: v.partidos, amarillas_pp: v.amarillas_pp, tarjetas_pp: v.tarjetas_pp };
    }),
  );
  return res;
}

/** Primer día civil (Madrid) con partidos después de `fecha`, mirando hasta 90 días. */
export async function proximoDiaConPartidosCacheado(fecha: string): Promise<string | null> {
  "use cache";
  cacheLife("estadisticas");
  const ds = getDataSource();
  const partidos = await ds.getPartidos(rangoDiasMadrid(sumarDias(fecha, 1), sumarDias(fecha, 90))).catch(() => []);
  let min: string | null = null;
  for (const p of partidos) if (min === null || p.fecha_utc < min) min = p.fecha_utc;
  return min ? fechaMadrid(min) : null;
}
