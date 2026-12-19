/**
 * Tendencias / Props (PLAN §6.2): filtros (en la URL), cálculo y ranking por hit rate.
 * Funciones puras: la página (servidor) carga los datos y añade la estimación del modelo
 * sólo a las tarjetas visibles.
 */
import {
  ALCANCES,
  contextoFiltro,
  hitRate,
  p90,
  promedio,
  tiraEquipo,
  tiposDeAlcance,
  tiraJugador,
  valorFilaEquipo,
  type AlcanceCompeticion,
  type ContextoFiltro,
  type FiltroCondicion,
  type HitRate,
  type ItemTira,
  type TiposCompeticion,
} from "./engine/ventanas";
import { valorMercadoJugador, type MercadoEquipo, type MercadoJugador } from "./mercados";
import type { Jugador, PartidoOnce, StatsEquipoPartido, StatsJugadorPartido, TipoOnce } from "./types";

// ---------- Filtros ------------------------------------------------------------------

export type VistaTendencias = "jugadores" | "equipos";
export type RangoDias = "hoy" | "manana" | "2d" | "7d";
export type VentanaTendencias = "U5" | "U10" | "temporada";
/** 'partido' = la condición (casa/fuera) del próximo partido de cada equipo. */
export type CondicionTendencias = "todos" | "partido" | "casa" | "fuera";

/** Mercados de la vista Equipos: los de equipo + BTTS (mercado de partido). */
export type MercadoTendenciaEquipo = Extract<MercadoEquipo, "goles" | "corners" | "tarjetas" | "remates"> | "btts";

export const MERCADOS_TENDENCIA_JUGADOR: { clave: MercadoJugador; etiqueta: string }[] = [
  { clave: "remates", etiqueta: "Remates" },
  { clave: "remates_puerta", etiqueta: "A puerta" },
  { clave: "faltas_cometidas", etiqueta: "Faltas" },
  { clave: "faltas_recibidas", etiqueta: "Faltas recibidas" },
  { clave: "entradas", etiqueta: "Entradas" },
  { clave: "tarjetas", etiqueta: "Tarjetas" },
  { clave: "goles_asistencias", etiqueta: "Goles/Asist." },
];

export const MERCADOS_TENDENCIA_EQUIPO: { clave: MercadoTendenciaEquipo; etiqueta: string }[] = [
  { clave: "goles", etiqueta: "Goles" },
  { clave: "btts", etiqueta: "BTTS" },
  { clave: "corners", etiqueta: "Córners" },
  { clave: "tarjetas", etiqueta: "Tarjetas" },
  { clave: "remates", etiqueta: "Tiros" },
];

/** Línea por defecto de cada pestaña (la más habitual en casas). */
export const LINEA_DEFECTO: Record<MercadoJugador | MercadoTendenciaEquipo, number> = {
  remates: 1.5,
  remates_puerta: 0.5,
  faltas_cometidas: 0.5,
  faltas_recibidas: 0.5,
  entradas: 1.5,
  tarjetas: 0.5,
  goles: 0.5,
  asistencias: 0.5,
  goles_asistencias: 0.5,
  corners: 4.5,
  btts: 0.5,
};
/** Para equipos, algunas claves comparten nombre con las de jugador pero no la línea típica. */
const LINEA_DEFECTO_EQUIPO: Record<MercadoTendenciaEquipo, number> = {
  goles: 1.5,
  btts: 0.5,
  corners: 4.5,
  tarjetas: 1.5,
  remates: 11.5,
};

export const RANGOS_DIAS: { clave: RangoDias; etiqueta: string }[] = [
  { clave: "hoy", etiqueta: "Hoy" },
  { clave: "manana", etiqueta: "Mañana" },
  { clave: "2d", etiqueta: "Hoy y mañana" },
  { clave: "7d", etiqueta: "7 días" },
];
export const VENTANAS_TENDENCIAS: { clave: VentanaTendencias; etiqueta: string }[] = [
  { clave: "U5", etiqueta: "U5" },
  { clave: "U10", etiqueta: "U10" },
  { clave: "temporada", etiqueta: "Temporada" },
];
export const CONDICIONES_TENDENCIAS: { clave: CondicionTendencias; etiqueta: string; descripcion: string }[] = [
  { clave: "todos", etiqueta: "Todos", descripcion: "Todos los partidos" },
  { clave: "partido", etiqueta: "Según partido", descripcion: "Casa o fuera, como en su próximo partido" },
  { clave: "casa", etiqueta: "Casa", descripcion: "Solo partidos en casa" },
  { clave: "fuera", etiqueta: "Fuera", descripcion: "Solo partidos fuera" },
];
export const HIT_RATES_MIN = [0, 0.5, 0.6, 0.7, 0.8, 0.9] as const;

export const LINEA_MIN = 0.5;
export const LINEA_MAX = 40.5;
export const PASO_LINEA = 1;
/** Partidos mínimos (con dato) en la ventana para entrar en el ranking. */
export const MIN_PARTIDOS = 3;
export const POR_PAGINA = 24;
export const MAX_MOSTRAR = 240;

export interface FiltrosTendencias {
  vista: VistaTendencias;
  mercado: MercadoJugador | MercadoTendenciaEquipo;
  dias: RangoDias;
  liga: number | null;
  partido: number | null;
  linea: number;
  ventana: VentanaTendencias;
  titulares: boolean;
  cond: CondicionTendencias;
  /** Hit rate mínimo (fracción). */
  hrMin: number;
  /** Alcance de competición (PLAN §1.1): 'liga' por defecto. */
  alcance: AlcanceCompeticion;
  /** Tarjetas mostradas. */
  n: number;
}

export function lineaDefecto(vista: VistaTendencias, mercado: string): number {
  if (vista === "equipos") return LINEA_DEFECTO_EQUIPO[mercado as MercadoTendenciaEquipo] ?? 1.5;
  return LINEA_DEFECTO[mercado as MercadoJugador] ?? 0.5;
}

export function filtrosPorDefecto(vista: VistaTendencias = "jugadores"): FiltrosTendencias {
  const mercado = vista === "equipos" ? "goles" : "remates";
  return {
    vista,
    mercado,
    dias: "2d",
    liga: null,
    partido: null,
    linea: lineaDefecto(vista, mercado),
    ventana: "U10",
    titulares: false,
    cond: "todos",
    hrMin: 0.6,
    alcance: "liga",
    n: POR_PAGINA,
  };
}

/** Redondea a múltiplos de 0,5 y limita al rango permitido. */
export function normalizarLinea(x: number): number {
  if (!Number.isFinite(x)) return LINEA_MIN;
  const r = Math.round(x * 2) / 2;
  return Math.min(LINEA_MAX, Math.max(0, r));
}

/** Paso del stepper: ±1 manteniendo líneas x,5; nunca por debajo de 0,5. */
export function pasoLinea(linea: number, dir: 1 | -1): number {
  return Math.min(LINEA_MAX, Math.max(LINEA_MIN, normalizarLinea(linea + dir * PASO_LINEA)));
}

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function leer(sp: Params, k: string): string | undefined {
  if (sp instanceof URLSearchParams) return sp.get(k) ?? undefined;
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
}

function entero(v: string | undefined): number | null {
  if (!v || !/^\d{1,9}$/.test(v)) return null;
  const n = Number(v);
  return n > 0 ? n : null;
}

/** Lee los filtros de los searchParams (valores inválidos ⇒ defecto). */
export function parsearFiltrosTendencias(sp: Params): FiltrosTendencias {
  const vista: VistaTendencias = leer(sp, "vista") === "equipos" ? "equipos" : "jugadores";
  const d = filtrosPorDefecto(vista);
  const m = leer(sp, "mercado");
  const lista = vista === "equipos" ? MERCADOS_TENDENCIA_EQUIPO : MERCADOS_TENDENCIA_JUGADOR;
  const mercado = (lista.find((x) => x.clave === m)?.clave ?? d.mercado) as FiltrosTendencias["mercado"];
  const lineaTxt = leer(sp, "linea");
  const lineaNum = lineaTxt !== undefined && /^\d+([.,]\d+)?$/.test(lineaTxt) ? Number(lineaTxt.replace(",", ".")) : NaN;
  const dias = RANGOS_DIAS.find((x) => x.clave === leer(sp, "dias"))?.clave ?? d.dias;
  const ventana = VENTANAS_TENDENCIAS.find((x) => x.clave === leer(sp, "ventana"))?.clave ?? d.ventana;
  const cond = CONDICIONES_TENDENCIAS.find((x) => x.clave === leer(sp, "cond"))?.clave ?? d.cond;
  const hrTxt = leer(sp, "hr");
  const hr = hrTxt !== undefined && /^\d{1,3}$/.test(hrTxt) ? Number(hrTxt) / 100 : NaN;
  const n = entero(leer(sp, "n"));
  return {
    vista,
    mercado,
    dias,
    liga: entero(leer(sp, "liga")),
    partido: entero(leer(sp, "partido")),
    linea: Number.isFinite(lineaNum) ? Math.max(LINEA_MIN, normalizarLinea(lineaNum)) : lineaDefecto(vista, mercado),
    ventana,
    titulares: vista === "jugadores" && leer(sp, "titulares") === "1",
    cond,
    hrMin: Number.isFinite(hr) && hr >= 0 && hr <= 1 ? hr : d.hrMin,
    alcance: ALCANCES.find((a) => a.clave === leer(sp, "comp"))?.clave ?? d.alcance,
    n: n === null ? POR_PAGINA : Math.min(MAX_MOSTRAR, Math.max(POR_PAGINA, Math.ceil(n / POR_PAGINA) * POR_PAGINA)),
  };
}

/** Serializa sólo lo que difiere del defecto (URLs cortas y compartibles). */
export function serializarFiltrosTendencias(f: FiltrosTendencias): string {
  const d = filtrosPorDefecto(f.vista);
  const p = new URLSearchParams();
  if (f.vista !== "jugadores") p.set("vista", f.vista);
  if (f.mercado !== d.mercado) p.set("mercado", f.mercado);
  if (f.dias !== d.dias) p.set("dias", f.dias);
  if (f.liga !== null) p.set("liga", String(f.liga));
  if (f.partido !== null) p.set("partido", String(f.partido));
  if (f.linea !== lineaDefecto(f.vista, f.mercado)) p.set("linea", String(f.linea));
  if (f.ventana !== d.ventana) p.set("ventana", f.ventana);
  if (f.vista === "jugadores" && f.titulares) p.set("titulares", "1");
  if (f.cond !== d.cond) p.set("cond", f.cond);
  if (Math.round(f.hrMin * 100) !== Math.round(d.hrMin * 100)) p.set("hr", String(Math.round(f.hrMin * 100)));
  if (f.alcance !== d.alcance) p.set("comp", f.alcance);
  if (f.n !== POR_PAGINA) p.set("n", String(f.n));
  return p.toString();
}

/** Aplica un cambio de filtros: cambiar de vista/mercado reinicia la línea y la paginación. */
export function cambiarFiltros(f: FiltrosTendencias, cambios: Partial<FiltrosTendencias>): FiltrosTendencias {
  let sig: FiltrosTendencias = { ...f, ...cambios };
  if (cambios.vista && cambios.vista !== f.vista) {
    const d = filtrosPorDefecto(cambios.vista);
    sig = { ...sig, mercado: d.mercado, linea: d.linea, titulares: false };
  }
  if (cambios.mercado && cambios.mercado !== f.mercado && cambios.linea === undefined) {
    sig.linea = lineaDefecto(sig.vista, sig.mercado);
  }
  if (cambios.liga !== undefined && cambios.liga !== f.liga && cambios.partido === undefined) sig.partido = null;
  if (cambios.dias !== undefined && cambios.dias !== f.dias && cambios.partido === undefined) sig.partido = null;
  if (cambios.n === undefined) sig.n = POR_PAGINA;
  return sig;
}

// ---------- Cálculo ------------------------------------------------------------------

/** Próximo partido de un equipo dentro del rango elegido. */
export interface ProximoEquipo {
  partido_id: number;
  fecha_utc: string;
  liga_id: number;
  equipo_id: number;
  rival_id: number;
  es_local: boolean;
  tipo_once: TipoOnce;
}

export type Titularidad = "oficial" | "previsto" | "suplente" | null;

export function titularidadDeOnce(once: Pick<PartidoOnce, "es_titular" | "tipo"> | null | undefined): Titularidad {
  if (!once) return null;
  if (!once.es_titular) return "suplente";
  return once.tipo;
}

/** Temporada completa (mismos filtros salvo la ventana): se muestra junto a U5/U10 (PLAN §1.4). */
export interface ResumenTemporadaTendencia {
  hit: HitRate;
  partidos: number;
  /** Sólo jugadores. */
  p90: number | null;
}

export interface ResumenTendencia {
  /** Temporada completa con los mismos filtros (condición, titularidad, competición). */
  temporada: ResumenTemporadaTendencia;
  hit: HitRate;
  partidos: number;
  promedio: number | null;
  /** Sólo jugadores. */
  p90: number | null;
  minutosMedios: number | null;
  titularidades: number | null;
}

interface BaseTendencia {
  clave: string;
  proximo: ProximoEquipo;
  /** Condición efectivamente aplicada ('todos' | 'casa' | 'fuera'). */
  condicion: FiltroCondicion;
  resumen: ResumenTendencia;
  tira: ItemTira[];
}

export interface TendenciaJugador extends BaseTendencia {
  tipo: "jugador";
  jugador: Pick<Jugador, "id" | "nombre" | "posicion" | "dorsal" | "foto_url" | "equipo_id">;
  titularidad: Titularidad;
}

export interface TendenciaEquipo extends BaseTendencia {
  tipo: "equipo" | "partido";
  equipo_id: number;
}

export type Tendencia = TendenciaJugador | TendenciaEquipo;

function condicionEfectiva(cond: CondicionTendencias, esLocal: boolean): FiltroCondicion {
  if (cond === "partido") return esLocal ? "casa" : "fuera";
  return cond;
}

function pasaCondicion(esLocal: boolean, c: FiltroCondicion): boolean {
  return c === "todos" || (c === "casa" ? esLocal : !esLocal);
}

function pasaAlcanceFila(liga_id: number, alcance: AlcanceCompeticion, ctx: ContextoFiltro): boolean {
  if (alcance === "todo") return true;
  return tiposDeAlcance(alcance).includes(ctx.tipoLiga?.(liga_id) ?? "liga");
}

function tamano(v: VentanaTendencias): number | null {
  return v === "U5" ? 5 : v === "U10" ? 10 : null;
}

function porFechaDesc<T extends { fecha_utc: string }>(a: T, b: T): number {
  return a.fecha_utc < b.fecha_utc ? 1 : a.fecha_utc > b.fecha_utc ? -1 : 0;
}

/** Orden del ranking: hit rate ↓, muestra ↓, promedio ↓. */
export function compararTendencias(a: Tendencia, b: Tendencia): number {
  return (
    (b.resumen.hit.tasa ?? -1) - (a.resumen.hit.tasa ?? -1) ||
    b.resumen.hit.total - a.resumen.hit.total ||
    (b.resumen.promedio ?? -1) - (a.resumen.promedio ?? -1) ||
    a.clave.localeCompare(b.clave)
  );
}

export interface EntradaTendenciasJugadores {
  /** Filas de la temporada actual de los equipos implicados. */
  filas: readonly StatsJugadorPartido[];
  jugadores: readonly Jugador[];
  /** equipo_id → próximo partido. */
  proximos: ReadonlyMap<number, ProximoEquipo>;
  /** jugador_id → fila del once del próximo partido. */
  onces: ReadonlyMap<number, Pick<PartidoOnce, "es_titular" | "tipo">>;
  temporada: string;
  filtros: Pick<FiltrosTendencias, "mercado" | "linea" | "ventana" | "titulares" | "cond" | "hrMin"> &
    Partial<Pick<FiltrosTendencias, "alcance">>;
  /** liga_id → tipo de competición (para el filtro de alcance). */
  tipos?: TiposCompeticion | null;
}

/**
 * Ranking de jugadores. Sólo filas de la temporada actual con minutos > 0, del equipo
 * actual del jugador (nunca mezcla temporadas ni competiciones: las filas vienen de la liga).
 */
export function calcularTendenciasJugadores(e: EntradaTendenciasJugadores): TendenciaJugador[] {
  const { mercado, linea, ventana, titulares, cond, hrMin } = e.filtros;
  const alcance = e.filtros.alcance ?? "liga";
  const ctx = contextoFiltro(e.temporada, e.tipos);
  const porJugador = new Map<number, StatsJugadorPartido[]>();
  for (const f of e.filas) {
    if (f.temporada !== e.temporada || f.minutos <= 0 || !pasaAlcanceFila(f.liga_id, alcance, ctx)) continue;
    const l = porJugador.get(f.jugador_id);
    if (l) l.push(f);
    else porJugador.set(f.jugador_id, [f]);
  }
  const n = tamano(ventana);
  const res: TendenciaJugador[] = [];
  for (const j of e.jugadores) {
    if (j.equipo_id === null) continue;
    const prox = e.proximos.get(j.equipo_id);
    const todas = porJugador.get(j.id);
    if (!prox || !todas) continue;
    const condicion = condicionEfectiva(cond, prox.es_local);
    const filasTemporada = todas
      .filter((f) => f.equipo_id === j.equipo_id && pasaCondicion(f.es_local, condicion) && (!titulares || f.es_titular))
      .sort(porFechaDesc);
    const filas = n !== null ? filasTemporada.slice(0, n) : filasTemporada;
    const valores = filas.map((f) => valorMercadoJugador(f, mercado));
    const hit = hitRate(valores, linea, "mas");
    if (hit.total < MIN_PARTIDOS || hit.tasa === null || hit.tasa + 1e-9 < hrMin) continue;
    const minutos = filas.reduce((a, f) => a + f.minutos, 0);
    res.push({
      tipo: "jugador",
      clave: `j:${j.id}`,
      jugador: { id: j.id, nombre: j.nombre, posicion: j.posicion, dorsal: j.dorsal, foto_url: j.foto_url, equipo_id: j.equipo_id },
      proximo: prox,
      condicion,
      titularidad: titularidadDeOnce(e.onces.get(j.id)),
      resumen: {
        temporada: {
          hit: n === null ? hit : hitRate(filasTemporada.map((f) => valorMercadoJugador(f, mercado)), linea, "mas"),
          partidos: filasTemporada.length,
          p90: p90(filasTemporada, mercado),
        },
        hit,
        partidos: filas.length,
        promedio: promedio(valores),
        p90: p90(filas, mercado),
        minutosMedios: filas.length ? minutos / filas.length : null,
        titularidades: filas.filter((f) => f.es_titular).length,
      },
      tira: tiraJugador(filas, mercado, linea, "mas", 10),
    });
  }
  return res.sort(compararTendencias);
}

export interface EntradaTendenciasEquipos {
  filas: readonly StatsEquipoPartido[];
  proximos: ReadonlyMap<number, ProximoEquipo>;
  temporada: string;
  filtros: Pick<FiltrosTendencias, "mercado" | "linea" | "ventana" | "cond" | "hrMin"> & Partial<Pick<FiltrosTendencias, "alcance">>;
  tipos?: TiposCompeticion | null;
}

export function calcularTendenciasEquipos(e: EntradaTendenciasEquipos): TendenciaEquipo[] {
  const { mercado, linea, ventana, cond, hrMin } = e.filtros;
  const alcance = e.filtros.alcance ?? "liga";
  const ctx = contextoFiltro(e.temporada, e.tipos);
  const porEquipo = new Map<number, StatsEquipoPartido[]>();
  for (const f of e.filas) {
    if (f.temporada !== e.temporada || !pasaAlcanceFila(f.liga_id, alcance, ctx)) continue;
    const l = porEquipo.get(f.equipo_id);
    if (l) l.push(f);
    else porEquipo.set(f.equipo_id, [f]);
  }
  const n = tamano(ventana);
  const res: TendenciaEquipo[] = [];
  for (const [equipoId, prox] of e.proximos) {
    const todas = porEquipo.get(equipoId);
    if (!todas) continue;
    const condicion = condicionEfectiva(cond, prox.es_local);
    const filasTemporada = todas.filter((f) => pasaCondicion(f.es_local, condicion)).sort(porFechaDesc);
    const filas = n !== null ? filasTemporada.slice(0, n) : filasTemporada;
    const valores = filas.map((f) => valorFilaEquipo(f, mercado));
    const hit = hitRate(valores, linea, "mas");
    if (hit.total < MIN_PARTIDOS || hit.tasa === null || hit.tasa + 1e-9 < hrMin) continue;
    res.push({
      tipo: mercado === "btts" ? "partido" : "equipo",
      clave: `e:${equipoId}`,
      equipo_id: equipoId,
      proximo: prox,
      condicion,
      resumen: {
        temporada: {
          hit: n === null ? hit : hitRate(filasTemporada.map((f) => valorFilaEquipo(f, mercado)), linea, "mas"),
          partidos: filasTemporada.length,
          p90: null,
        },
        hit,
        partidos: filas.length,
        promedio: promedio(valores),
        p90: null,
        minutosMedios: null,
        titularidades: null,
      },
      tira: tiraEquipo(filas, mercado, linea, "mas", 10),
    });
  }
  return res.sort(compararTendencias);
}

/** Rango de días civiles (Madrid) [desde, hasta] para el filtro. */
export function diasDelRango(r: RangoDias, hoy: string, sumarDias: (f: string, d: number) => string): [string, string] {
  switch (r) {
    case "hoy":
      return [hoy, hoy];
    case "manana":
      return [sumarDias(hoy, 1), sumarDias(hoy, 1)];
    case "2d":
      return [hoy, sumarDias(hoy, 1)];
    default:
      return [hoy, sumarDias(hoy, 6)];
  }
}
