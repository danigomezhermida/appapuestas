/**
 * Lógica pura de la ficha de equipo (PLAN §6, Fase 4): filtros del gráfico de mercado (en la
 * URL), serie por partido con la línea móvil, tabla de medias total/casa/fuera y racha de
 * resultados.
 */
import {
  ALCANCES,
  contextoFiltro,
  esAcierto,
  filtrarFilasEquipo,
  hitRate,
  promedio,
  valorFilaEquipo,
  type AlcanceCompeticion,
  type FiltroCondicion,
  type HitRate,
  type TiposCompeticion,
} from "./engine/ventanas";
import type { PuntoGrafico } from "./ficha";
import { esMercadoEquipo, esMercadoPartido, lineasSugeridas, type MercadoEquipo, type MercadoPartido } from "./mercados";
import { normalizarLinea } from "./tendencias";
import type { Condicion, Lado, StatsEquipoPartido, VEquipoTemporada, VLigaMedias } from "./types";

/** Mercados del gráfico de equipo: los del equipo + totales del partido calculados desde su fila. */
export type MercadoGraficoEquipo = MercadoEquipo | Extract<MercadoPartido, "goles_total" | "corners_total" | "tarjetas_total" | "btts">;

export const MERCADOS_GRAFICO_EQUIPO: { clave: MercadoGraficoEquipo; etiqueta: string; tipo: "equipo" | "partido" }[] = [
  { clave: "goles", etiqueta: "Goles", tipo: "equipo" },
  { clave: "corners", etiqueta: "Córners", tipo: "equipo" },
  { clave: "tarjetas", etiqueta: "Tarjetas", tipo: "equipo" },
  { clave: "remates", etiqueta: "Tiros", tipo: "equipo" },
  { clave: "remates_puerta", etiqueta: "Tiros a puerta", tipo: "equipo" },
  { clave: "faltas_cometidas", etiqueta: "Faltas", tipo: "equipo" },
  { clave: "goles_1p", etiqueta: "Goles 1ª parte", tipo: "equipo" },
  { clave: "goles_total", etiqueta: "Goles (total)", tipo: "partido" },
  { clave: "corners_total", etiqueta: "Córners (total)", tipo: "partido" },
  { clave: "tarjetas_total", etiqueta: "Tarjetas (total)", tipo: "partido" },
  { clave: "btts", etiqueta: "Ambos marcan", tipo: "partido" },
];

export type VentanaEquipo = "U5" | "U10" | "temporada" | "temporada_anterior";

export const VENTANAS_EQUIPO: { clave: VentanaEquipo; etiqueta: string }[] = [
  { clave: "U5", etiqueta: "U5" },
  { clave: "U10", etiqueta: "U10" },
  { clave: "temporada", etiqueta: "Temporada" },
  { clave: "temporada_anterior", etiqueta: "Temp. anterior" },
];

export interface FiltrosEquipoFicha {
  mercado: MercadoGraficoEquipo;
  linea: number;
  lado: Lado;
  ventana: VentanaEquipo;
  condicion: FiltroCondicion;
  /** Alcance de competición (PLAN §1.1): 'liga' por defecto. */
  alcance: AlcanceCompeticion;
}

export function tipoMercadoGrafico(m: MercadoGraficoEquipo): "equipo" | "partido" {
  return esMercadoPartido(m) ? "partido" : "equipo";
}

export function lineaDefectoEquipo(m: MercadoGraficoEquipo): number {
  const l = lineasSugeridas(tipoMercadoGrafico(m), m);
  return l[Math.floor((l.length - 1) / 2)] ?? 0.5;
}

export const FILTROS_EQUIPO_DEFECTO: FiltrosEquipoFicha = {
  mercado: "goles",
  linea: lineaDefectoEquipo("goles"),
  lado: "mas",
  ventana: "U10",
  condicion: "todos",
  alcance: "liga",
};

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function leer(sp: Params, k: string): string | undefined {
  if (sp instanceof URLSearchParams) return sp.get(k) ?? undefined;
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
}

function esMercadoGrafico(m: string | undefined): m is MercadoGraficoEquipo {
  return !!m && MERCADOS_GRAFICO_EQUIPO.some((x) => x.clave === m);
}

export function parsearFiltrosEquipo(sp: Params): FiltrosEquipoFicha {
  const d = FILTROS_EQUIPO_DEFECTO;
  const m = leer(sp, "mercado");
  const mercado = esMercadoGrafico(m) ? m : d.mercado;
  const lt = leer(sp, "linea");
  const l = lt !== undefined && /^\d+([.,]\d+)?$/.test(lt) ? Number(lt.replace(",", ".")) : NaN;
  const v = leer(sp, "ventana");
  const c = leer(sp, "cond");
  const comp = leer(sp, "comp");
  return {
    mercado,
    linea: mercado === "btts" ? 0.5 : Number.isFinite(l) ? Math.max(0.5, Math.min(40.5, normalizarLinea(l))) : lineaDefectoEquipo(mercado),
    lado: leer(sp, "lado") === "menos" ? "menos" : "mas",
    ventana: VENTANAS_EQUIPO.find((x) => x.clave === v)?.clave ?? d.ventana,
    condicion: c === "casa" || c === "fuera" ? c : "todos",
    alcance: ALCANCES.find((a) => a.clave === comp)?.clave ?? d.alcance,
  };
}

export function serializarFiltrosEquipo(f: FiltrosEquipoFicha): string {
  const d = FILTROS_EQUIPO_DEFECTO;
  const p = new URLSearchParams();
  if (f.mercado !== d.mercado) p.set("mercado", f.mercado);
  if (f.mercado !== "btts" && f.linea !== lineaDefectoEquipo(f.mercado)) p.set("linea", String(f.linea));
  if (f.lado !== "mas") p.set("lado", f.lado);
  if (f.ventana !== d.ventana) p.set("ventana", f.ventana);
  if (f.condicion !== "todos") p.set("cond", f.condicion);
  if (f.alcance !== d.alcance) p.set("comp", f.alcance);
  return p.toString();
}

/** Serie del gráfico (orden cronológico). Las filas de equipo son siempre "titulares" de 90'. */
export function serieEquipo(
  filas: readonly StatsEquipoPartido[],
  f: FiltrosEquipoFicha,
  temporadaActual: string,
  tipos?: TiposCompeticion | null,
): PuntoGrafico[] {
  const sel = filtrarFilasEquipo(
    filas,
    { ventana: f.ventana, condicion: f.condicion, alcance: f.alcance ?? "liga" },
    contextoFiltro(temporadaActual, tipos),
  );
  return [...sel].reverse().map((s) => {
    const valor = valorFilaEquipo(s, f.mercado);
    return {
      partido_id: s.partido_id,
      fecha_utc: s.fecha_utc,
      rival_id: s.rival_id,
      es_local: s.es_local,
      es_titular: true,
      minutos: 90,
      valor,
      acierto: esAcierto(valor, f.linea, f.lado),
    };
  });
}

export function resumenSerieEquipo(puntos: readonly PuntoGrafico[], linea: number, lado: Lado): { hit: HitRate; media: number | null } {
  const v = puntos.map((p) => p.valor);
  return { hit: hitRate(v, linea, lado), media: promedio(v) };
}

// ---------- Tabla de medias ---------------------------------------------------------

export interface FilaMedias {
  clave: string;
  etiqueta: string;
  total: number | null;
  casa: number | null;
  fuera: number | null;
  liga: number | null;
  decimales: number;
  pct?: boolean;
}

/** Filas de v_equipo_temporada → tabla Total / Casa / Fuera (+ media de la liga por equipo-partido). */
export function tablaMedias(
  filas: readonly VEquipoTemporada[],
  ligaMedias: readonly VLigaMedias[],
): { partidos: Record<Condicion, number>; filas: FilaMedias[] } {
  const de = (c: Condicion) => filas.find((v) => v.condicion === c) ?? null;
  const t = de("total");
  const l = de("local");
  const v = de("visitante");
  const lg = ligaMedias.find((m) => m.condicion === "total") ?? null;
  const fila = (clave: keyof VEquipoTemporada, etiqueta: string, decimales = 2, liga: number | null = null, pct = false): FilaMedias => ({
    clave: String(clave),
    etiqueta,
    total: (t?.[clave] as number | null | undefined) ?? null,
    casa: (l?.[clave] as number | null | undefined) ?? null,
    fuera: (v?.[clave] as number | null | undefined) ?? null,
    liga,
    decimales,
    pct,
  });
  return {
    partidos: { total: t?.partidos ?? 0, local: l?.partidos ?? 0, visitante: v?.partidos ?? 0 },
    filas: [
      fila("goles", "Goles a favor", 2, lg?.goles ?? null),
      fila("goles_encajados", "Goles en contra", 2, lg?.goles ?? null),
      fila("xg", "xG a favor", 2, lg?.xg ?? null),
      fila("xga", "xG en contra", 2, lg?.xg ?? null),
      fila("goles_1p", "Goles 1ª parte", 2, lg?.goles_1p ?? null),
      fila("goles_2p", "Goles 2ª parte", 2, lg && lg.goles !== null && lg.goles_1p !== null ? lg.goles - lg.goles_1p : null),
      fila("remates", "Tiros", 1, lg?.remates ?? null),
      fila("remates_concedidos", "Tiros concedidos", 1, lg?.remates ?? null),
      fila("remates_puerta", "Tiros a puerta", 1, lg?.remates_puerta ?? null),
      fila("remates_puerta_concedidos", "A puerta concedidos", 1, lg?.remates_puerta ?? null),
      fila("corners", "Córners a favor", 1, lg?.corners ?? null),
      fila("corners_concedidos", "Córners en contra", 1, lg?.corners ?? null),
      fila("faltas_cometidas", "Faltas cometidas", 1, lg?.faltas_cometidas ?? null),
      fila("faltas_recibidas", "Faltas recibidas", 1, lg?.faltas_recibidas ?? null),
      fila("tarjetas", "Tarjetas", 2, lg?.tarjetas ?? null),
      fila("tarjetas_rival", "Tarjetas provocadas", 2, lg?.tarjetas ?? null),
      fila("posesion", "Posesión (%)", 1, lg?.posesion ?? null),
      fila("btts_rate", "Ambos marcan", 0, null, true),
    ],
  };
}

// ---------- Resultados ----------------------------------------------------------------

export type Resultado = "G" | "E" | "P";

export function resultadoDe(golesFavor: number | null, golesContra: number | null): Resultado | null {
  if (golesFavor === null || golesContra === null) return null;
  return golesFavor > golesContra ? "G" : golesFavor < golesContra ? "P" : "E";
}

export function esMercadoGraficoEquipo(m: string): boolean {
  return esMercadoEquipo(m) || esMercadoGrafico(m);
}
