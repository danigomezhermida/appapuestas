/**
 * Resolución local de líneas pendientes. Reglas IDÉNTICAS a
 * `resolver_lineas_pendientes()` (supabase/migrations/0004_resolver_lineas.sql):
 *   · sólo estado 'pendiente' y modo 'partido', con partido en stats_completas o cancelado
 *   · partido cancelado                              → 'anulada'
 *   · jugador sin fila de stats o con 0 minutos      → 'anulada' (valor_real null), pero sólo si
 *     llegaron las filas de equipo del partido: sin ellas los datos están incompletos (p. ej. una
 *     respuesta truncada) y la línea se reintenta en vez de anularse para siempre. En SQL las
 *     filas de equipo existen siempre con stats_completas, así que el resultado es el mismo.
 *   · equipo/partido sin filas o valor NULL          → se deja pendiente (reintento)
 *   · valor = línea                                  → 'anulada' (push)
 *   · 'mas': verde si valor > línea · 'menos': verde si valor < línea · si no 'rojo'
 */
import { valorMercadoEquipo, valorMercadoJugador, valorMercadoPartido } from "../mercados";
import type { EstadoLinea, Partido, StatsEquipoPartido, StatsJugadorPartido } from "../types";
import type { LineaSeguida } from "./lineas";

export type PartidoResolucion = Pick<Partido, "id" | "estado" | "stats_completas" | "local_id" | "visitante_id">;

export interface DatosResolucion {
  partidos: PartidoResolucion[];
  statsJugador: StatsJugadorPartido[];
  statsEquipo: StatsEquipoPartido[];
}

export interface ResultadoResolucion {
  lineas: LineaSeguida[];
  resueltas: number;
}

/** IDs que hacen falta para resolver las líneas pendientes en modo partido. */
export function idsPendientes(lineas: readonly LineaSeguida[]): { partidos: number[]; jugadores: number[] } {
  const p = new Set<number>();
  const j = new Set<number>();
  for (const l of lineas) {
    if (l.estado !== "pendiente" || l.modo !== "partido" || l.partido_id === null) continue;
    p.add(l.partido_id);
    if (l.tipo_objetivo === "jugador" && l.jugador_id !== null) j.add(l.jugador_id);
  }
  return { partidos: [...p].sort((a, b) => a - b), jugadores: [...j].sort((a, b) => a - b) };
}

export function resolverLineasLocales(
  lineas: readonly LineaSeguida[],
  datos: DatosResolucion,
  ahora: Date = new Date(),
): ResultadoResolucion {
  const partidos = new Map(datos.partidos.map((p) => [p.id, p]));
  const sj = new Map(datos.statsJugador.map((s) => [`${s.partido_id}:${s.jugador_id}`, s]));
  const se = new Map(datos.statsEquipo.map((s) => [`${s.partido_id}:${s.equipo_id}`, s]));
  const conStatsEquipo = new Set(datos.statsEquipo.map((s) => s.partido_id));
  const t = ahora.toISOString();
  let resueltas = 0;

  const res = lineas.map((l) => {
    if (l.estado !== "pendiente" || l.modo !== "partido" || l.partido_id === null) return l;
    const p = partidos.get(l.partido_id);
    if (!p || !(p.stats_completas || p.estado === "cancelado")) return l;

    let v: number | null = null;
    let nuevo: EstadoLinea | null = null;

    if (p.estado === "cancelado") {
      nuevo = "anulada";
    } else if (l.tipo_objetivo === "jugador") {
      const fila = l.jugador_id === null ? undefined : sj.get(`${p.id}:${l.jugador_id}`);
      if (fila && (fila.minutos ?? 0) > 0) v = valorMercadoJugador(fila, l.mercado);
      else if (fila || conStatsEquipo.has(p.id)) nuevo = "anulada";
      else return l; // sin ninguna fila del partido: datos incompletos, se reintentará
    } else if (l.tipo_objetivo === "equipo") {
      const fila = l.equipo_id === null ? undefined : se.get(`${p.id}:${l.equipo_id}`);
      if (fila) v = valorMercadoEquipo(fila, l.mercado);
    } else if (l.tipo_objetivo === "partido") {
      const a = se.get(`${p.id}:${p.local_id}`);
      const b = se.get(`${p.id}:${p.visitante_id}`);
      if (a && b) v = valorMercadoPartido(a, b, l.mercado);
    }

    if (nuevo === null) {
      if (v === null) return l; // falta el dato: se reintentará
      if (v === l.linea) nuevo = "anulada";
      else if ((l.lado === "mas" && v > l.linea) || (l.lado === "menos" && v < l.linea)) nuevo = "verde";
      else nuevo = "rojo";
    }

    resueltas++;
    return { ...l, estado: nuevo, valor_real: v, resuelta_en: t, actualizado_en: t };
  });

  return { lineas: res, resueltas };
}
