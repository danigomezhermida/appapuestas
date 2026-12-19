/**
 * Contexto de un cruce: ranking de lo que concede el rival (semáforo), medias del árbitro
 * frente a la liga y métricas rápidas de la Jornada (local en casa vs visitante fuera).
 * Todo sale de las vistas v_equipo_temporada / v_liga_medias / v_arbitro_temporada.
 */
import { CONCESION_EQUIPO, CONCESION_JUGADOR, esMercadoEquipo, esMercadoJugador, MEDIA_LIGA_DE_CONCESION } from "./mercados";
import type { Lado, MetricaEquipoTemporada, VArbitroTemporada, VEquipoTemporada, VLigaMedias } from "./types";

export type Semaforo = "verde" | "ambar" | "rojo";

/** Etiquetas de la métrica concedida (lo que "permite" el rival). */
export const ETIQUETA_CONCESION: Partial<Record<MetricaEquipoTemporada, string>> = {
  remates_concedidos: "Remates concedidos",
  remates_puerta_concedidos: "Remates a puerta concedidos",
  faltas_recibidas: "Faltas que recibe",
  faltas_cometidas: "Faltas que comete",
  posesion: "Posesión media",
  goles_encajados: "Goles encajados",
  goles_encajados_1p: "Goles encajados 1ª parte",
  corners_concedidos: "Córners concedidos",
  tarjetas_rival: "Tarjetas que provoca al rival",
  xga: "xG en contra",
};

/** Métrica de v_equipo_temporada que "concede" el rival para un mercado (jugador o equipo). */
export function metricaConcesion(tipo: "jugador" | "equipo", mercado: string): MetricaEquipoTemporada | null {
  if (tipo === "jugador" && esMercadoJugador(mercado)) return CONCESION_JUGADOR[mercado];
  if (tipo === "equipo" && esMercadoEquipo(mercado)) return CONCESION_EQUIPO[mercado];
  return null;
}

export interface RankingConcesion {
  metrica: MetricaEquipoTemporada;
  etiqueta: string;
  /** 1 = el que más concede de la liga. */
  rank: number;
  total: number;
  valor: number;
  media_liga: number | null;
  partidos: number;
  /** Tercio de la liga en lo que concede (independiente del lado). */
  nivel: "mucho" | "media" | "poco";
  /** Color: favorable (verde) o desfavorable (rojo) para el lado elegido. */
  semaforo: Semaforo;
  lado: Lado;
}

/**
 * Posición (1..N) del rival en lo que concede para la métrica (orden descendente:
 * 1 = concede más ⇒ más favorable para el lado "más"). Tercios ⇒ semáforo, invertido
 * para el lado "menos" (un rival que concede mucho es desfavorable para el «menos de»).
 * Usa las filas `condicion = 'total'` de la temporada.
 */
export function rankingConcesion(
  equiposLiga: readonly VEquipoTemporada[],
  rivalId: number,
  metrica: MetricaEquipoTemporada,
  ligaTotal?: Partial<VLigaMedias> | null,
  lado: Lado = "mas",
): RankingConcesion | null {
  const filas = equiposLiga.filter(
    (v) => v.condicion === "total" && typeof v[metrica] === "number" && Number.isFinite(v[metrica] as number),
  );
  const rival = filas.find((v) => v.equipo_id === rivalId);
  if (!rival) return null;
  const valor = rival[metrica] as number;
  // rank = 1 + nº de equipos con valor estrictamente mayor (empates comparten puesto)
  const rank = 1 + filas.filter((v) => (v[metrica] as number) > valor + 1e-9).length;
  const total = filas.length;
  const tercio = total / 3;
  const nivel = rank <= Math.ceil(tercio) ? "mucho" : rank <= Math.ceil(2 * tercio) ? "media" : "poco";
  const paraMas: Semaforo = nivel === "mucho" ? "verde" : nivel === "media" ? "ambar" : "rojo";
  const semaforo: Semaforo = lado === "mas" ? paraMas : paraMas === "verde" ? "rojo" : paraMas === "rojo" ? "verde" : "ambar";
  const colLiga = MEDIA_LIGA_DE_CONCESION[metrica];
  const mediaLiga = ligaTotal && colLiga && typeof ligaTotal[colLiga] === "number" ? (ligaTotal[colLiga] as number) : null;
  return {
    metrica,
    etiqueta: ETIQUETA_CONCESION[metrica] ?? metrica,
    rank,
    total,
    valor,
    media_liga: mediaLiga,
    partidos: rival.partidos,
    nivel,
    semaforo,
    lado,
  };
}

export interface ComparacionArbitro {
  partidos: number;
  faltas_pp: number | null;
  amarillas_pp: number | null;
  rojas_pp: number | null;
  tarjetas_pp: number | null;
  /** Medias de la liga por partido (ambos equipos). */
  liga_faltas_pp: number | null;
  liga_tarjetas_pp: number | null;
  /** Diferencia relativa de tarjetas frente a la liga (0.2 = +20 %). */
  delta_tarjetas: number | null;
  delta_faltas: number | null;
}

export function compararArbitro(
  a: VArbitroTemporada | null | undefined,
  ligaTotal: Partial<VLigaMedias> | null | undefined,
): ComparacionArbitro | null {
  if (!a) return null;
  const lf = typeof ligaTotal?.faltas_cometidas === "number" ? ligaTotal.faltas_cometidas * 2 : null;
  const lt = typeof ligaTotal?.tarjetas === "number" ? ligaTotal.tarjetas * 2 : null;
  const rel = (x: number | null, base: number | null) => (x !== null && base !== null && base > 0 ? x / base - 1 : null);
  return {
    partidos: a.partidos,
    faltas_pp: a.faltas_pp,
    amarillas_pp: a.amarillas_pp,
    rojas_pp: a.rojas_pp,
    tarjetas_pp: a.tarjetas_pp,
    liga_faltas_pp: lf,
    liga_tarjetas_pp: lt,
    delta_tarjetas: rel(a.tarjetas_pp, lt),
    delta_faltas: rel(a.faltas_pp, lf),
  };
}

// ---------- Jornada: métricas rápidas del cruce -------------------------------------

export interface MetricasLado {
  partidos: number;
  goles: number | null;
  goles_encajados: number | null;
  xg: number | null;
  xga: number | null;
  corners: number | null;
  btts_rate: number | null;
}

export interface MetricasCruce {
  /** Local jugando EN CASA esta temporada. */
  local: MetricasLado | null;
  /** Visitante jugando FUERA esta temporada. */
  visitante: MetricasLado | null;
  /** Media de goles totales esperable (GF local casa + GF visitante fuera, promediado con lo encajado). */
  goles_esperados: number | null;
  /** BTTS medio de ambos (local en casa, visitante fuera). */
  btts_medio: number | null;
}

function lado(v: VEquipoTemporada | undefined): MetricasLado | null {
  if (!v || v.partidos <= 0) return null;
  return {
    partidos: v.partidos,
    goles: v.goles,
    goles_encajados: v.goles_encajados,
    xg: v.xg,
    xga: v.xga,
    corners: v.corners,
    btts_rate: v.btts_rate,
  };
}

function mediaDe(a: number | null | undefined, b: number | null | undefined): number | null {
  return typeof a === "number" && typeof b === "number" ? (a + b) / 2 : null;
}

/**
 * Métricas rápidas de un cruce: local en casa vs visitante fuera (filas 'local'/'visitante'
 * de v_equipo_temporada de la temporada actual).
 */
export function metricasCruce(
  filas: readonly VEquipoTemporada[],
  localId: number,
  visitanteId: number,
): MetricasCruce {
  const l = lado(filas.find((v) => v.equipo_id === localId && v.condicion === "local"));
  const v = lado(filas.find((x) => x.equipo_id === visitanteId && x.condicion === "visitante"));
  const gl = mediaDe(l?.goles, v?.goles_encajados);
  const gv = mediaDe(v?.goles, l?.goles_encajados);
  return {
    local: l,
    visitante: v,
    goles_esperados: gl !== null && gv !== null ? gl + gv : null,
    btts_medio: mediaDe(l?.btts_rate, v?.btts_rate),
  };
}
