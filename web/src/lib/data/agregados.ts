/**
 * Réplica en TypeScript de las vistas de 0003_views.sql (para el modo demo y tests).
 * Misma semántica que SQL: avg ignora NULL, tarjetas con coalesce, redondeo numeric(6,3)/(6,2).
 */
import type {
  Condicion,
  Partido,
  StatsEquipoPartido,
  VArbitroTemporada,
  VEquipoTemporada,
  VLigaMedias,
} from "../types";
import type { MediasArbitrajeLiga, PartidoArbitro } from "./fuente";

function redondear(n: number | null, dec: number): number | null {
  if (n === null) return null;
  const f = 10 ** dec;
  return Math.round(n * f) / f;
}

/** avg() de SQL: ignora NULL; NULL si no hay valores. */
function avg(xs: readonly (number | null)[]): number | null {
  let s = 0;
  let n = 0;
  for (const x of xs) {
    if (x === null || x === undefined) continue;
    s += x;
    n++;
  }
  return n ? s / n : null;
}

const r3 = (xs: readonly (number | null)[]) => redondear(avg(xs), 3);

function filaEquipoTemporada(
  filas: readonly StatsEquipoPartido[],
  equipo_id: number,
  liga_id: number,
  temporada: string,
  condicion: Condicion,
): VEquipoTemporada {
  const col = (k: keyof StatsEquipoPartido) => filas.map((f) => f[k] as number | null);
  return {
    equipo_id,
    liga_id,
    temporada,
    condicion,
    partidos: filas.length,
    goles: r3(col("goles")),
    goles_encajados: r3(col("goles_encajados")),
    goles_1p: r3(col("goles_1p")),
    goles_encajados_1p: r3(col("goles_encajados_1p")),
    goles_2p: r3(col("goles_2p")),
    goles_encajados_2p: r3(col("goles_encajados_2p")),
    xg: r3(col("xg")),
    xga: r3(col("xga")),
    remates: r3(col("remates")),
    remates_concedidos: r3(col("remates_concedidos")),
    remates_puerta: r3(col("remates_puerta")),
    remates_puerta_concedidos: r3(col("remates_puerta_concedidos")),
    corners: r3(col("corners")),
    corners_concedidos: r3(col("corners_concedidos")),
    faltas_cometidas: r3(col("faltas_cometidas")),
    faltas_recibidas: r3(col("faltas_recibidas")),
    tarjetas: r3(filas.map((f) => (f.amarillas ?? 0) + (f.rojas ?? 0))),
    tarjetas_rival: r3(filas.map((f) => (f.amarillas_rival ?? 0) + (f.rojas_rival ?? 0))),
    posesion: r3(col("posesion")),
    btts_rate: r3(filas.map((f) => (f.goles !== null && f.goles > 0 && f.goles_encajados !== null && f.goles_encajados > 0 ? 1 : 0))),
  };
}

/**
 * v_equipo_temporada: una fila por (equipo, liga, temporada) con condicion 'total'
 * y otra por cada condición presente ('local' / 'visitante').
 * `filas` deben ser sólo de partidos con stats_completas.
 */
export function calcularEquipoTemporada(filas: readonly StatsEquipoPartido[]): VEquipoTemporada[] {
  const grupos = new Map<string, StatsEquipoPartido[]>();
  for (const f of filas) {
    const k = `${f.equipo_id}|${f.liga_id}|${f.temporada}`;
    const g = grupos.get(k);
    if (g) g.push(f);
    else grupos.set(k, [f]);
  }
  const res: VEquipoTemporada[] = [];
  for (const g of grupos.values()) {
    const { equipo_id, liga_id, temporada } = g[0];
    res.push(filaEquipoTemporada(g, equipo_id, liga_id, temporada, "total"));
    const loc = g.filter((f) => f.es_local);
    const vis = g.filter((f) => !f.es_local);
    if (loc.length) res.push(filaEquipoTemporada(loc, equipo_id, liga_id, temporada, "local"));
    if (vis.length) res.push(filaEquipoTemporada(vis, equipo_id, liga_id, temporada, "visitante"));
  }
  return res;
}

function filaLigaMedias(filas: readonly StatsEquipoPartido[], liga_id: number, temporada: string, condicion: Condicion): VLigaMedias {
  const col = (k: keyof StatsEquipoPartido) => filas.map((f) => f[k] as number | null);
  return {
    liga_id,
    temporada,
    condicion,
    filas: filas.length,
    goles: r3(col("goles")),
    goles_1p: r3(col("goles_1p")),
    xg: r3(col("xg")),
    remates: r3(col("remates")),
    remates_puerta: r3(col("remates_puerta")),
    corners: r3(col("corners")),
    faltas_cometidas: r3(col("faltas_cometidas")),
    faltas_recibidas: r3(col("faltas_recibidas")),
    tarjetas: r3(filas.map((f) => (f.amarillas ?? 0) + (f.rojas ?? 0))),
    posesion: r3(col("posesion")),
  };
}

/** v_liga_medias para filas de UNA liga y temporada (stats completas). */
export function calcularLigaMedias(filas: readonly StatsEquipoPartido[], liga_id: number, temporada: string): VLigaMedias[] {
  if (!filas.length) return [];
  const res = [filaLigaMedias(filas, liga_id, temporada, "total")];
  const loc = filas.filter((f) => f.es_local);
  const vis = filas.filter((f) => !f.es_local);
  if (loc.length) res.push(filaLigaMedias(loc, liga_id, temporada, "local"));
  if (vis.length) res.push(filaLigaMedias(vis, liga_id, temporada, "visitante"));
  return res;
}

/** v_arbitro_temporada a partir de partidos (con stats completas) y sus filas de equipo. */
export function calcularArbitroTemporada(
  partidos: readonly Pick<Partido, "id" | "arbitro_id" | "temporada" | "stats_completas" | "penaltis_local" | "penaltis_visitante">[],
  statsPorPartido: ReadonlyMap<number, readonly StatsEquipoPartido[]>,
): VArbitroTemporada[] {
  const grupos = new Map<string, { arbitro_id: number; temporada: string; filas: { faltas: number | null; amarillas: number; rojas: number; penaltis: number }[] }>();
  for (const p of partidos) {
    if (p.arbitro_id === null || !p.stats_completas) continue;
    const s = statsPorPartido.get(p.id);
    if (!s || !s.length) continue; // join interno
    const faltasVals = s.map((x) => x.faltas_cometidas).filter((x): x is number => x !== null);
    const k = `${p.arbitro_id}|${p.temporada}`;
    let g = grupos.get(k);
    if (!g) {
      g = { arbitro_id: p.arbitro_id, temporada: p.temporada, filas: [] };
      grupos.set(k, g);
    }
    g.filas.push({
      faltas: faltasVals.length ? faltasVals.reduce((a, b) => a + b, 0) : null,
      amarillas: s.reduce((a, x) => a + (x.amarillas ?? 0), 0),
      rojas: s.reduce((a, x) => a + (x.rojas ?? 0), 0),
      penaltis: (p.penaltis_local ?? 0) + (p.penaltis_visitante ?? 0),
    });
  }
  return [...grupos.values()].map((g) => ({
    arbitro_id: g.arbitro_id,
    temporada: g.temporada,
    partidos: g.filas.length,
    faltas_pp: redondear(avg(g.filas.map((f) => f.faltas)), 2),
    amarillas_pp: redondear(avg(g.filas.map((f) => f.amarillas)), 2),
    rojas_pp: redondear(avg(g.filas.map((f) => f.rojas)), 3),
    tarjetas_pp: redondear(avg(g.filas.map((f) => f.amarillas + f.rojas)), 2),
    penaltis: g.filas.reduce((a, f) => a + f.penaltis, 0),
    penaltis_pp: redondear(avg(g.filas.map((f) => f.penaltis)), 3),
  }));
}

/**
 * Medias arbitrales de la liga (por partido, ambos equipos) con la misma definición que
 * v_arbitro_temporada pero sin agrupar por árbitro: incluye partidos sin árbitro asignado.
 */
export function calcularMediasArbitrajeLiga(
  partidos: readonly Pick<Partido, "id" | "temporada" | "stats_completas" | "penaltis_local" | "penaltis_visitante">[],
  statsPorPartido: ReadonlyMap<number, readonly StatsEquipoPartido[]>,
  liga_id: number,
  temporada: string,
): MediasArbitrajeLiga | null {
  const [v] = calcularArbitroTemporada(
    partidos.filter((p) => p.temporada === temporada).map((p) => ({ ...p, arbitro_id: 0, temporada })),
    statsPorPartido,
  );
  if (!v) return null;
  return {
    liga_id,
    temporada,
    partidos: v.partidos,
    faltas_pp: v.faltas_pp,
    amarillas_pp: v.amarillas_pp,
    rojas_pp: v.rojas_pp,
    tarjetas_pp: v.tarjetas_pp,
    penaltis_pp: v.penaltis_pp,
  };
}

/**
 * v_arbitro_temporada a partir de la lista de partidos pitados (ya filtrada por temporada
 * y, si procede, por fecha): para la «foto» pre-partido del árbitro sin datos posteriores.
 */
export function arbitroTemporadaDesdePartidos(
  lista: readonly Pick<PartidoArbitro, "faltas" | "amarillas" | "rojas" | "penaltis">[],
  arbitro_id: number,
  temporada: string,
): VArbitroTemporada | null {
  if (!lista.length) return null;
  return {
    arbitro_id,
    temporada,
    partidos: lista.length,
    faltas_pp: redondear(avg(lista.map((f) => f.faltas)), 2),
    amarillas_pp: redondear(avg(lista.map((f) => f.amarillas)), 2),
    rojas_pp: redondear(avg(lista.map((f) => f.rojas)), 3),
    tarjetas_pp: redondear(avg(lista.map((f) => f.amarillas + f.rojas)), 2),
    penaltis: lista.reduce((a, f) => a + f.penaltis, 0),
    penaltis_pp: redondear(avg(lista.map((f) => f.penaltis)), 3),
  };
}
