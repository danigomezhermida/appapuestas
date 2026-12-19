/**
 * Claves de mercado — idénticas en SQL (0004_resolver_lineas.sql), Python
 * (etl/futbol_etl/mercados.py) y aquí. Ver docs/CONTRACTS.md §4.
 */
import type {
  MetricaEquipoTemporada,
  MetricaLigaMedias,
  StatsEquipoPartido,
  StatsJugadorPartido,
  TipoObjetivo,
} from "./types";

// ---------- Jugador --------------------------------------------------------------
export const MERCADOS_JUGADOR = [
  "remates",
  "remates_puerta",
  "faltas_cometidas",
  "faltas_recibidas",
  "entradas",
  "tarjetas",
  "goles",
  "asistencias",
  "goles_asistencias",
] as const;
export type MercadoJugador = (typeof MERCADOS_JUGADOR)[number];

export const ETIQUETAS_MERCADO_JUGADOR: Record<MercadoJugador, string> = {
  remates: "Remates",
  remates_puerta: "A puerta",
  faltas_cometidas: "Faltas",
  faltas_recibidas: "Faltas recibidas",
  entradas: "Entradas",
  tarjetas: "Tarjetas",
  goles: "Goles",
  asistencias: "Asistencias",
  goles_asistencias: "Goles/Asist.",
};

// ---------- Equipo ---------------------------------------------------------------
export const MERCADOS_EQUIPO = [
  "goles",
  "goles_1p",
  "corners",
  "tarjetas",
  "remates",
  "remates_puerta",
  "faltas_cometidas",
] as const;
export type MercadoEquipo = (typeof MERCADOS_EQUIPO)[number];

export const ETIQUETAS_MERCADO_EQUIPO: Record<MercadoEquipo, string> = {
  goles: "Goles",
  goles_1p: "Goles 1ª parte",
  corners: "Córners",
  tarjetas: "Tarjetas",
  remates: "Tiros",
  remates_puerta: "Tiros a puerta",
  faltas_cometidas: "Faltas",
};

// ---------- Partido --------------------------------------------------------------
export const MERCADOS_PARTIDO = [
  "goles_total",
  "goles_1p_total",
  "corners_total",
  "tarjetas_total",
  "remates_total",
  "faltas_total",
  "btts",
] as const;
export type MercadoPartido = (typeof MERCADOS_PARTIDO)[number];

export const ETIQUETAS_MERCADO_PARTIDO: Record<MercadoPartido, string> = {
  goles_total: "Goles (total)",
  goles_1p_total: "Goles 1ª parte (total)",
  corners_total: "Córners (total)",
  tarjetas_total: "Tarjetas (total)",
  remates_total: "Tiros (total)",
  faltas_total: "Faltas (total)",
  btts: "Ambos marcan",
};

/** Línea fija del mercado BTTS (1 si ambos marcan). */
export const LINEA_BTTS = 0.5;

/** Mercado de equipo que se suma en ambos equipos para cada total de partido. */
export const PARTIDO_A_EQUIPO: Record<Exclude<MercadoPartido, "btts">, MercadoEquipo> = {
  goles_total: "goles",
  goles_1p_total: "goles_1p",
  corners_total: "corners",
  tarjetas_total: "tarjetas",
  remates_total: "remates",
  faltas_total: "faltas_cometidas",
};

export type Mercado = MercadoJugador | MercadoEquipo | MercadoPartido;

export function esMercadoJugador(m: string): m is MercadoJugador {
  return (MERCADOS_JUGADOR as readonly string[]).includes(m);
}
export function esMercadoEquipo(m: string): m is MercadoEquipo {
  return (MERCADOS_EQUIPO as readonly string[]).includes(m);
}
export function esMercadoPartido(m: string): m is MercadoPartido {
  return (MERCADOS_PARTIDO as readonly string[]).includes(m);
}

export function esMercadoValido(tipo: TipoObjetivo, mercado: string): boolean {
  if (tipo === "jugador") return esMercadoJugador(mercado);
  if (tipo === "equipo") return esMercadoEquipo(mercado);
  return esMercadoPartido(mercado);
}

export function etiquetaMercado(tipo: TipoObjetivo, mercado: string): string {
  if (tipo === "jugador" && esMercadoJugador(mercado)) return ETIQUETAS_MERCADO_JUGADOR[mercado];
  if (tipo === "equipo" && esMercadoEquipo(mercado)) return ETIQUETAS_MERCADO_EQUIPO[mercado];
  if (tipo === "partido" && esMercadoPartido(mercado)) return ETIQUETAS_MERCADO_PARTIDO[mercado];
  return mercado;
}

// ---------- Extractores de valor (espejo exacto de las funciones SQL) ------------

/** Espejo de `valor_mercado_jugador()` (0004). Devuelve null si falta el dato. */
export function valorMercadoJugador(
  s: Pick<
    StatsJugadorPartido,
    | "remates"
    | "remates_puerta"
    | "faltas_cometidas"
    | "faltas_recibidas"
    | "entradas"
    | "amarillas"
    | "rojas"
    | "goles"
    | "asistencias"
  >,
  mercado: string,
): number | null {
  switch (mercado) {
    case "remates":
      return s.remates;
    case "remates_puerta":
      return s.remates_puerta;
    case "faltas_cometidas":
      return s.faltas_cometidas;
    case "faltas_recibidas":
      return s.faltas_recibidas;
    case "entradas":
      return s.entradas;
    case "tarjetas":
      return (s.amarillas ?? 0) + (s.rojas ?? 0);
    case "goles":
      return s.goles;
    case "asistencias":
      return s.asistencias;
    case "goles_asistencias":
      return (s.goles ?? 0) + (s.asistencias ?? 0);
    default:
      return null;
  }
}

/** Espejo de `valor_mercado_equipo()` (0004). */
export function valorMercadoEquipo(s: StatsEquipoPartido, mercado: string): number | null {
  switch (mercado) {
    case "goles":
      return s.goles;
    case "goles_1p":
      return s.goles_1p;
    case "corners":
      return s.corners;
    case "tarjetas":
      return (s.amarillas ?? 0) + (s.rojas ?? 0);
    case "remates":
      return s.remates;
    case "remates_puerta":
      return s.remates_puerta;
    case "faltas_cometidas":
      return s.faltas_cometidas;
    default:
      return null;
  }
}

function sumaNull(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : a + b;
}

/**
 * Espejo de la rama `tipo_objetivo = 'partido'` de `resolver_lineas_pendientes()`:
 * suma de ambas filas de stats_equipo_partido (a = local, b = visitante).
 * Igual que en SQL, una suma con un operando NULL da NULL (salvo tarjetas, con coalesce).
 */
export function valorMercadoPartido(
  a: StatsEquipoPartido,
  b: StatsEquipoPartido,
  mercado: string,
): number | null {
  switch (mercado) {
    case "goles_total":
      return sumaNull(a.goles, b.goles);
    case "goles_1p_total":
      return sumaNull(a.goles_1p, b.goles_1p);
    case "corners_total":
      return sumaNull(a.corners, b.corners);
    case "tarjetas_total":
      return (a.amarillas ?? 0) + (a.rojas ?? 0) + (b.amarillas ?? 0) + (b.rojas ?? 0);
    case "remates_total":
      return sumaNull(a.remates, b.remates);
    case "faltas_total":
      return sumaNull(a.faltas_cometidas, b.faltas_cometidas);
    case "btts":
      if (a.goles === null || b.goles === null) return null;
      return a.goles > 0 && b.goles > 0 ? 1 : 0;
    default:
      return null;
  }
}

/**
 * Total de partido calculado desde UNA sola fila de equipo usando sus columnas
 * "concedidas" (útil para tendencias de partido de un equipo sin cargar la fila rival).
 */
export function valorMercadoPartidoDesdeFila(s: StatsEquipoPartido, mercado: string): number | null {
  switch (mercado) {
    case "goles_total":
      return sumaNull(s.goles, s.goles_encajados);
    case "goles_1p_total":
      return sumaNull(s.goles_1p, s.goles_encajados_1p);
    case "corners_total":
      return sumaNull(s.corners, s.corners_concedidos);
    case "tarjetas_total":
      return (s.amarillas ?? 0) + (s.rojas ?? 0) + (s.amarillas_rival ?? 0) + (s.rojas_rival ?? 0);
    case "remates_total":
      return sumaNull(s.remates, s.remates_concedidos);
    case "faltas_total":
      return sumaNull(s.faltas_cometidas, s.faltas_recibidas);
    case "btts":
      if (s.goles === null || s.goles_encajados === null) return null;
      return s.goles > 0 && s.goles_encajados > 0 ? 1 : 0;
    default:
      return null;
  }
}

// ---------- Factor rival: métrica concedida por el rival -------------------------

/** Mercado de equipo → columna de v_equipo_temporada que concede el rival (CONTRACTS §4). */
export const CONCESION_EQUIPO: Record<MercadoEquipo, MetricaEquipoTemporada> = {
  goles: "goles_encajados",
  goles_1p: "goles_encajados_1p",
  corners: "corners_concedidos",
  tarjetas: "tarjetas_rival",
  remates: "remates_concedidos",
  remates_puerta: "remates_puerta_concedidos",
  faltas_cometidas: "faltas_recibidas",
};

/** Mercado de jugador → columna de v_equipo_temporada DEL RIVAL (CONTRACTS §4). */
export const CONCESION_JUGADOR: Record<MercadoJugador, MetricaEquipoTemporada> = {
  remates: "remates_concedidos",
  remates_puerta: "remates_puerta_concedidos",
  faltas_cometidas: "faltas_recibidas",
  faltas_recibidas: "faltas_cometidas",
  entradas: "posesion",
  tarjetas: "faltas_recibidas",
  goles: "goles_encajados",
  asistencias: "goles_encajados",
  goles_asistencias: "goles_encajados",
};

/**
 * Columna de v_liga_medias que sirve de denominador para cada métrica de concesión
 * (la media de la liga de lo concedido = media de lo producido por equipo-partido).
 */
export const MEDIA_LIGA_DE_CONCESION: Partial<Record<MetricaEquipoTemporada, MetricaLigaMedias>> = {
  goles_encajados: "goles",
  goles_encajados_1p: "goles_1p",
  corners_concedidos: "corners",
  tarjetas_rival: "tarjetas",
  remates_concedidos: "remates",
  remates_puerta_concedidos: "remates_puerta",
  faltas_recibidas: "faltas_recibidas",
  faltas_cometidas: "faltas_cometidas",
  posesion: "posesion",
  xga: "xg",
};

/** Columna de v_equipo_temporada / v_liga_medias con la media del propio mercado de equipo. */
export const MEDIA_EQUIPO_DE_MERCADO: Record<MercadoEquipo, MetricaEquipoTemporada & MetricaLigaMedias> = {
  goles: "goles",
  goles_1p: "goles_1p",
  corners: "corners",
  tarjetas: "tarjetas",
  remates: "remates",
  remates_puerta: "remates_puerta",
  faltas_cometidas: "faltas_cometidas",
};

/** Pestañas de Tendencias (PLAN §6.2). */
export const PESTANAS_TENDENCIAS_JUGADOR: { clave: MercadoJugador; etiqueta: string }[] = [
  { clave: "remates", etiqueta: "Remates" },
  { clave: "remates_puerta", etiqueta: "A puerta" },
  { clave: "faltas_cometidas", etiqueta: "Faltas" },
  { clave: "faltas_recibidas", etiqueta: "Faltas recibidas" },
  { clave: "entradas", etiqueta: "Entradas" },
  { clave: "tarjetas", etiqueta: "Tarjetas" },
  { clave: "goles_asistencias", etiqueta: "Goles/Asist." },
];

export const PESTANAS_TENDENCIAS_EQUIPO: { tipo: "equipo" | "partido"; clave: Mercado; etiqueta: string }[] = [
  { tipo: "equipo", clave: "goles", etiqueta: "Goles" },
  { tipo: "partido", clave: "btts", etiqueta: "BTTS" },
  { tipo: "equipo", clave: "corners", etiqueta: "Córners" },
  { tipo: "equipo", clave: "tarjetas", etiqueta: "Tarjetas" },
  { tipo: "equipo", clave: "remates", etiqueta: "Tiros" },
];

/** Líneas sugeridas por tipo y mercado (estilo casa: x.5). */
const LINEAS_JUGADOR: Record<MercadoJugador, number[]> = {
  remates: [0.5, 1.5, 2.5, 3.5],
  remates_puerta: [0.5, 1.5, 2.5],
  faltas_cometidas: [0.5, 1.5, 2.5],
  faltas_recibidas: [0.5, 1.5, 2.5],
  entradas: [0.5, 1.5, 2.5, 3.5],
  tarjetas: [0.5],
  goles: [0.5, 1.5],
  asistencias: [0.5],
  goles_asistencias: [0.5, 1.5],
};
const LINEAS_EQUIPO: Record<MercadoEquipo, number[]> = {
  goles: [0.5, 1.5, 2.5],
  goles_1p: [0.5, 1.5],
  corners: [3.5, 4.5, 5.5, 6.5],
  tarjetas: [0.5, 1.5, 2.5, 3.5],
  remates: [9.5, 11.5, 13.5, 15.5],
  remates_puerta: [2.5, 3.5, 4.5, 5.5],
  faltas_cometidas: [9.5, 10.5, 11.5, 12.5],
};
const LINEAS_PARTIDO: Record<MercadoPartido, number[]> = {
  goles_total: [1.5, 2.5, 3.5],
  goles_1p_total: [0.5, 1.5],
  corners_total: [8.5, 9.5, 10.5, 11.5],
  tarjetas_total: [3.5, 4.5, 5.5],
  remates_total: [20.5, 22.5, 24.5, 26.5],
  faltas_total: [20.5, 22.5, 24.5],
  btts: [LINEA_BTTS],
};

export function lineasSugeridas(tipo: TipoObjetivo, mercado: string): number[] {
  if (tipo === "jugador" && esMercadoJugador(mercado)) return LINEAS_JUGADOR[mercado];
  if (tipo === "equipo" && esMercadoEquipo(mercado)) return LINEAS_EQUIPO[mercado];
  if (tipo === "partido" && esMercadoPartido(mercado)) return LINEAS_PARTIDO[mercado];
  return [0.5, 1.5, 2.5];
}
