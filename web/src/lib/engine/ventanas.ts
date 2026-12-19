/**
 * Ventanas, filtros anti-sesgo y estadísticas descriptivas (PLAN §1, §6).
 *  - Nunca mezclar temporadas: U5/U10/U15/Temporada usan sólo la temporada actual;
 *    'temporada_anterior' sólo la anterior.
 *  - Nunca mezclar competiciones por defecto: alcance 'liga'.
 *  - Separar titular/suplente: 'titular' (es_titular) o 'min60' (≥ 60 minutos).
 */
import { valorMercadoJugador, valorMercadoEquipo, valorMercadoPartidoDesdeFila, esMercadoPartido } from "../mercados";
import { temporadaAnterior } from "../temporada";
import type { Lado, StatsEquipoPartido, StatsJugadorPartido, TipoCompeticion } from "../types";

export type Ventana = "U5" | "U10" | "U15" | "temporada" | "temporada_anterior";
export type FiltroCondicion = "todos" | "casa" | "fuera";
export type FiltroTitular = "todos" | "titular" | "min60";
export type AlcanceCompeticion = "liga" | "club" | "todo";

export const VENTANAS: { clave: Ventana; etiqueta: string }[] = [
  { clave: "U5", etiqueta: "U5" },
  { clave: "U10", etiqueta: "U10" },
  { clave: "U15", etiqueta: "U15" },
  { clave: "temporada", etiqueta: "Temporada" },
  { clave: "temporada_anterior", etiqueta: "Temp. anterior" },
];
export const CONDICIONES: { clave: FiltroCondicion; etiqueta: string }[] = [
  { clave: "todos", etiqueta: "Todos" },
  { clave: "casa", etiqueta: "Casa" },
  { clave: "fuera", etiqueta: "Fuera" },
];
export const FILTROS_TITULAR: { clave: FiltroTitular; etiqueta: string }[] = [
  { clave: "todos", etiqueta: "Todos" },
  { clave: "titular", etiqueta: "Solo titular" },
  { clave: "min60", etiqueta: "≥ 60 min" },
];
export const ALCANCES: { clave: AlcanceCompeticion; etiqueta: string }[] = [
  { clave: "liga", etiqueta: "Solo liga" },
  { clave: "club", etiqueta: "Todas de club" },
  { clave: "todo", etiqueta: "Todo" },
];

export const MINUTOS_ALTERNATIVA_TITULAR = 60;

export function tamanoVentana(v: Ventana): number | null {
  switch (v) {
    case "U5":
      return 5;
    case "U10":
      return 10;
    case "U15":
      return 15;
    default:
      return null;
  }
}

export function tiposDeAlcance(a: AlcanceCompeticion): TipoCompeticion[] {
  if (a === "liga") return ["liga"];
  if (a === "club") return ["liga", "copa", "europa"];
  return ["liga", "copa", "europa", "seleccion"];
}

export interface FiltrosJugador {
  ventana: Ventana;
  condicion: FiltroCondicion;
  titular: FiltroTitular;
  alcance: AlcanceCompeticion;
}

export interface FiltrosEquipo {
  ventana: Ventana;
  condicion: FiltroCondicion;
  alcance: AlcanceCompeticion;
}

export const FILTROS_JUGADOR_DEFECTO: FiltrosJugador = {
  ventana: "U10",
  condicion: "todos",
  titular: "todos",
  alcance: "liga",
};

export interface ContextoFiltro {
  /** Temporada actual ('2026-27'). */
  temporadaActual: string;
  /** Tipo de competición de cada liga_id (para el filtro de alcance). Desconocida ⇒ se trata como 'liga'. */
  tipoLiga?: (ligaId: number) => TipoCompeticion | undefined;
}

function porFechaDesc<T extends { fecha_utc: string }>(a: T, b: T): number {
  return a.fecha_utc < b.fecha_utc ? 1 : a.fecha_utc > b.fecha_utc ? -1 : 0;
}

function temporadaDeVentana(v: Ventana, actual: string): string {
  return v === "temporada_anterior" ? temporadaAnterior(actual) : actual;
}

function pasaAlcance(ligaId: number, alcance: AlcanceCompeticion, ctx: ContextoFiltro): boolean {
  if (alcance === "todo") return true;
  const tipo = ctx.tipoLiga?.(ligaId) ?? "liga";
  return tiposDeAlcance(alcance).includes(tipo);
}

/** Mapa liga_id → tipo de competición (de la tabla `ligas`). */
export type TiposCompeticion = Readonly<Record<number, TipoCompeticion>>;

/** Contexto de filtro a partir de un mapa de tipos (ligas desconocidas ⇒ 'liga'). */
export function contextoFiltro(temporadaActual: string, tipos?: TiposCompeticion | null): ContextoFiltro {
  return tipos ? { temporadaActual, tipoLiga: (id) => tipos[id] } : { temporadaActual };
}

/**
 * Filtra filas por alcance de competición (PLAN §1.1): 'liga' (defecto) sólo ligas,
 * 'club' liga + copa + europa, 'todo' sin filtro.
 */
export function filtrarPorAlcance<T extends { liga_id: number }>(
  filas: readonly T[],
  alcance: AlcanceCompeticion,
  tipos?: TiposCompeticion | null,
): T[] {
  const ctx = contextoFiltro("", tipos);
  return filas.filter((f) => pasaAlcance(f.liga_id, alcance, ctx));
}

/** true si alguna fila es de una competición que no es liga (las opciones de alcance cambian algo). */
export function hayCompeticionesNoLiga(filas: readonly { liga_id: number }[], tipos?: TiposCompeticion | null): boolean {
  return !!tipos && filas.some((f) => (tipos[f.liga_id] ?? "liga") !== "liga");
}

function pasaCondicion(esLocal: boolean, c: FiltroCondicion): boolean {
  return c === "todos" || (c === "casa" ? esLocal : !esLocal);
}

/**
 * Filtra filas de un jugador (sólo apariciones con minutos > 0), ordenadas de más reciente
 * a más antigua, y recorta a la ventana.
 */
export function filtrarFilasJugador(
  filas: readonly StatsJugadorPartido[],
  filtros: FiltrosJugador,
  ctx: ContextoFiltro,
): StatsJugadorPartido[] {
  const temporada = temporadaDeVentana(filtros.ventana, ctx.temporadaActual);
  const res = filas
    .filter(
      (f) =>
        f.minutos > 0 &&
        f.temporada === temporada &&
        pasaAlcance(f.liga_id, filtros.alcance, ctx) &&
        pasaCondicion(f.es_local, filtros.condicion) &&
        (filtros.titular === "todos" ||
          (filtros.titular === "titular" ? f.es_titular : f.minutos >= MINUTOS_ALTERNATIVA_TITULAR)),
    )
    .sort(porFechaDesc);
  const n = tamanoVentana(filtros.ventana);
  return n === null ? res : res.slice(0, n);
}

/** Igual que `filtrarFilasJugador` para filas de equipo. */
export function filtrarFilasEquipo(
  filas: readonly StatsEquipoPartido[],
  filtros: FiltrosEquipo,
  ctx: ContextoFiltro,
): StatsEquipoPartido[] {
  const temporada = temporadaDeVentana(filtros.ventana, ctx.temporadaActual);
  const res = filas
    .filter(
      (f) =>
        f.temporada === temporada &&
        pasaAlcance(f.liga_id, filtros.alcance, ctx) &&
        pasaCondicion(f.es_local, filtros.condicion),
    )
    .sort(porFechaDesc);
  const n = tamanoVentana(filtros.ventana);
  return n === null ? res : res.slice(0, n);
}

// ---------- Aciertos -----------------------------------------------------------

/** Hit: valor > línea (más) / valor < línea (menos). Igualdad con línea entera ⇒ push (null). */
export function esAcierto(valor: number | null, linea: number, lado: Lado): boolean | null {
  if (valor === null || !Number.isFinite(valor)) return null;
  if (valor === linea) return null;
  return lado === "mas" ? valor > linea : valor < linea;
}

export interface HitRate {
  aciertos: number;
  fallos: number;
  /** Partidos sin dato o push (no cuentan en el récord). */
  nulos: number;
  /** aciertos + fallos */
  total: number;
  /** aciertos / total, o null si total = 0. */
  tasa: number | null;
}

export function hitRate(valores: readonly (number | null)[], linea: number, lado: Lado): HitRate {
  let aciertos = 0;
  let fallos = 0;
  let nulos = 0;
  for (const v of valores) {
    const a = esAcierto(v, linea, lado);
    if (a === null) nulos++;
    else if (a) aciertos++;
    else fallos++;
  }
  const total = aciertos + fallos;
  return { aciertos, fallos, nulos, total, tasa: total > 0 ? aciertos / total : null };
}

/** Récord estilo '7/10'. */
export function record(h: HitRate): string {
  return `${h.aciertos}/${h.total}`;
}

// ---------- Resúmenes ----------------------------------------------------------

export interface ResumenJugador {
  partidos: number;
  minutos: number;
  titularidades: number;
  total: number;
  promedio: number | null;
  /** Tasa por 90 minutos. */
  p90: number | null;
  minutosMedios: number | null;
  hit: HitRate;
}

export function valoresJugador(filas: readonly StatsJugadorPartido[], mercado: string): (number | null)[] {
  return filas.map((f) => valorMercadoJugador(f, mercado));
}

export function p90(filas: readonly StatsJugadorPartido[], mercado: string): number | null {
  let total = 0;
  let minutos = 0;
  for (const f of filas) {
    const v = valorMercadoJugador(f, mercado);
    if (v === null || f.minutos <= 0) continue;
    total += v;
    minutos += f.minutos;
  }
  return minutos > 0 ? (total / minutos) * 90 : null;
}

export function promedio(valores: readonly (number | null)[]): number | null {
  const v = valores.filter((x): x is number => x !== null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function resumenJugador(
  filas: readonly StatsJugadorPartido[],
  mercado: string,
  linea: number,
  lado: Lado = "mas",
): ResumenJugador {
  const valores = valoresJugador(filas, mercado);
  const minutos = filas.reduce((a, f) => a + f.minutos, 0);
  const total = valores.reduce<number>((a, v) => a + (v ?? 0), 0);
  return {
    partidos: filas.length,
    minutos,
    titularidades: filas.filter((f) => f.es_titular).length,
    total,
    promedio: promedio(valores),
    p90: p90(filas, mercado),
    minutosMedios: filas.length ? minutos / filas.length : null,
    hit: hitRate(valores, linea, lado),
  };
}

/** Valor de una fila de equipo para un mercado de equipo o un total de partido. */
export function valorFilaEquipo(f: StatsEquipoPartido, mercado: string): number | null {
  return esMercadoPartido(mercado) ? valorMercadoPartidoDesdeFila(f, mercado) : valorMercadoEquipo(f, mercado);
}

export interface ResumenEquipo {
  partidos: number;
  total: number;
  promedio: number | null;
  hit: HitRate;
}

export function resumenEquipo(
  filas: readonly StatsEquipoPartido[],
  mercado: string,
  linea: number,
  lado: Lado = "mas",
): ResumenEquipo {
  const valores = filas.map((f) => valorFilaEquipo(f, mercado));
  return {
    partidos: filas.length,
    total: valores.reduce<number>((a, v) => a + (v ?? 0), 0),
    promedio: promedio(valores),
    hit: hitRate(valores, linea, lado),
  };
}

// ---------- Tira de últimos N --------------------------------------------------

export interface ItemTira {
  partido_id: number;
  fecha_utc: string;
  es_local: boolean;
  rival_id: number;
  /** null para filas de equipo. */
  minutos: number | null;
  es_titular: boolean | null;
  valor: number | null;
  acierto: boolean | null;
}

/** Últimos N partidos en orden cronológico (más antiguo → más reciente) para la tira visual. */
export function tiraJugador(
  filas: readonly StatsJugadorPartido[],
  mercado: string,
  linea: number,
  lado: Lado = "mas",
  n = 10,
): ItemTira[] {
  return [...filas]
    .sort(porFechaDesc)
    .slice(0, n)
    .reverse()
    .map((f) => {
      const valor = valorMercadoJugador(f, mercado);
      return {
        partido_id: f.partido_id,
        fecha_utc: f.fecha_utc,
        es_local: f.es_local,
        rival_id: f.rival_id,
        minutos: f.minutos,
        es_titular: f.es_titular,
        valor,
        acierto: esAcierto(valor, linea, lado),
      };
    });
}

export function tiraEquipo(
  filas: readonly StatsEquipoPartido[],
  mercado: string,
  linea: number,
  lado: Lado = "mas",
  n = 10,
): ItemTira[] {
  return [...filas]
    .sort(porFechaDesc)
    .slice(0, n)
    .reverse()
    .map((f) => {
      const valor = valorFilaEquipo(f, mercado);
      return {
        partido_id: f.partido_id,
        fecha_utc: f.fecha_utc,
        es_local: f.es_local,
        rival_id: f.rival_id,
        minutos: null,
        es_titular: null,
        valor,
        acierto: esAcierto(valor, linea, lado),
      };
    });
}

// ---------- Racha vs Realidad --------------------------------------------------

export interface RachaVsRealidad {
  u5: HitRate;
  u7: HitRate;
  u10: HitRate;
  temporada: HitRate;
  /** U5 supera a la temporada en ≥ 25 pt. */
  rachaInflada: boolean;
  /**
   * Aciertos en los últimos 7 partidos CON DATO (se saltan los partidos sin stat; un push
   * en línea entera cuenta como no acierto). null si no hay 7 partidos con dato.
   */
  aciertosUltimos7: number | null;
  /** Menos de 4 aciertos en los últimos 7 partidos con dato (PLAN §5.2 '< 4/7'). */
  rachaFloja: boolean;
  /** Diferencia (fracción) U5 − temporada. */
  diferenciaU5: number | null;
}

export const UMBRAL_RACHA_PT = 0.25;

/**
 * Compara la racha reciente con la temporada completa. `valoresTemporada` en orden
 * de más reciente a más antiguo (como devuelve `filtrarFilasJugador`).
 */
export function rachaVsRealidad(
  valoresTemporada: readonly (number | null)[],
  linea: number,
  lado: Lado = "mas",
): RachaVsRealidad {
  const u5 = hitRate(valoresTemporada.slice(0, 5), linea, lado);
  const u7 = hitRate(valoresTemporada.slice(0, 7), linea, lado);
  const u10 = hitRate(valoresTemporada.slice(0, 10), linea, lado);
  const temporada = hitRate(valoresTemporada, linea, lado);
  const diferenciaU5 = u5.tasa !== null && temporada.tasa !== null ? u5.tasa - temporada.tasa : null;
  // '< 4/7' sobre los 7 partidos más recientes con dato: un nulo no debe apagar la alerta,
  // y un push no es un acierto (en 7 partidos con 3 push y 2 aciertos el récord es 2/7).
  const conDato = valoresTemporada.filter((v): v is number => v !== null && Number.isFinite(v)).slice(0, 7);
  const aciertosUltimos7 =
    conDato.length >= 7 ? conDato.filter((v) => esAcierto(v, linea, lado) === true).length : null;
  return {
    u5,
    u7,
    u10,
    temporada,
    rachaInflada: diferenciaU5 !== null && diferenciaU5 >= UMBRAL_RACHA_PT - 1e-9,
    aciertosUltimos7,
    rachaFloja: aciertosUltimos7 !== null && aciertosUltimos7 < 4,
    diferenciaU5,
  };
}
