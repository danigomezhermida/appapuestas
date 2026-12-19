/**
 * Lógica pura de la ficha de jugador (PLAN §6.3): filtros (también en la URL),
 * serie del gráfico por partido y bloque «Racha vs Realidad».
 */
import {
  ALCANCES,
  contextoFiltro,
  filtrarFilasJugador,
  esAcierto,
  hitRate,
  p90,
  promedio,
  rachaVsRealidad,
  type FiltroCondicion,
  type HitRate,
  type AlcanceCompeticion,
  type RachaVsRealidad,
  type TiposCompeticion,
  type Ventana,
} from "./engine/ventanas";
import { esMercadoJugador, valorMercadoJugador, type MercadoJugador } from "./mercados";
import { normalizarLinea, LINEA_DEFECTO, LINEA_MIN } from "./tendencias";
import type { Lado, StatsJugadorPartido } from "./types";

export interface FiltrosFicha {
  mercado: MercadoJugador;
  linea: number;
  lado: Lado;
  ventana: Ventana;
  condicion: FiltroCondicion;
  soloTitular: boolean;
  /** Alcance de competición (PLAN §1.1): 'liga' por defecto. */
  alcance: AlcanceCompeticion;
}

export const VENTANAS_FICHA: { clave: Ventana; etiqueta: string }[] = [
  { clave: "U5", etiqueta: "U5" },
  { clave: "U10", etiqueta: "U10" },
  { clave: "U15", etiqueta: "U15" },
  { clave: "temporada", etiqueta: "Temporada" },
  { clave: "temporada_anterior", etiqueta: "Temp. anterior" },
];

export const FILTROS_FICHA_DEFECTO: FiltrosFicha = {
  mercado: "remates",
  linea: LINEA_DEFECTO.remates,
  lado: "mas",
  ventana: "U10",
  condicion: "todos",
  soloTitular: false,
  alcance: "liga",
};

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function leer(sp: Params, k: string): string | undefined {
  if (sp instanceof URLSearchParams) return sp.get(k) ?? undefined;
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
}

export function parsearFiltrosFicha(sp: Params): FiltrosFicha {
  const d = FILTROS_FICHA_DEFECTO;
  const m = leer(sp, "mercado");
  const mercado = m && esMercadoJugador(m) ? m : d.mercado;
  const lt = leer(sp, "linea");
  const l = lt !== undefined && /^\d+([.,]\d+)?$/.test(lt) ? Number(lt.replace(",", ".")) : NaN;
  const v = leer(sp, "ventana");
  const c = leer(sp, "cond");
  const comp = leer(sp, "comp");
  return {
    mercado,
    linea: Number.isFinite(l) ? Math.max(LINEA_MIN, normalizarLinea(l)) : LINEA_DEFECTO[mercado],
    lado: leer(sp, "lado") === "menos" ? "menos" : "mas",
    ventana: VENTANAS_FICHA.find((x) => x.clave === v)?.clave ?? d.ventana,
    condicion: c === "casa" || c === "fuera" ? c : "todos",
    soloTitular: leer(sp, "titular") === "1",
    alcance: ALCANCES.find((a) => a.clave === comp)?.clave ?? d.alcance,
  };
}

export function serializarFiltrosFicha(f: FiltrosFicha): string {
  const d = FILTROS_FICHA_DEFECTO;
  const p = new URLSearchParams();
  if (f.mercado !== d.mercado) p.set("mercado", f.mercado);
  if (f.linea !== LINEA_DEFECTO[f.mercado]) p.set("linea", String(f.linea));
  if (f.lado !== "mas") p.set("lado", f.lado);
  if (f.ventana !== d.ventana) p.set("ventana", f.ventana);
  if (f.condicion !== "todos") p.set("cond", f.condicion);
  if (f.soloTitular) p.set("titular", "1");
  if (f.alcance !== d.alcance) p.set("comp", f.alcance);
  return p.toString();
}

export interface PuntoGrafico {
  partido_id: number;
  fecha_utc: string;
  rival_id: number;
  es_local: boolean;
  es_titular: boolean;
  minutos: number;
  valor: number | null;
  /** true acierto · false fallo · null sin dato / push. */
  acierto: boolean | null;
}

/**
 * Filas visibles en el gráfico (orden cronológico, más antiguo → más reciente).
 * 'temporada_anterior' usa SÓLO la temporada anterior (filas `filasAnterior`).
 */
export function serieGrafico(
  filasActual: readonly StatsJugadorPartido[],
  filasAnterior: readonly StatsJugadorPartido[],
  f: FiltrosFicha,
  temporadaActual: string,
  tipos?: TiposCompeticion | null,
): PuntoGrafico[] {
  const origen = f.ventana === "temporada_anterior" ? filasAnterior : filasActual;
  const filas = filtrarFilasJugador(
    origen,
    { ventana: f.ventana, condicion: f.condicion, titular: f.soloTitular ? "titular" : "todos", alcance: f.alcance ?? "liga" },
    contextoFiltro(temporadaActual, tipos),
  );
  return [...filas].reverse().map((s) => {
    const valor = valorMercadoJugador(s, f.mercado);
    return {
      partido_id: s.partido_id,
      fecha_utc: s.fecha_utc,
      rival_id: s.rival_id,
      es_local: s.es_local,
      es_titular: s.es_titular,
      minutos: s.minutos,
      valor,
      acierto: esAcierto(valor, f.linea, f.lado),
    };
  });
}

export interface ResumenSerie {
  hit: HitRate;
  partidos: number;
  titularidades: number;
  promedio: number | null;
  p90: number | null;
  minutosMedios: number | null;
  maximo: number | null;
}

export function resumenSerie(puntos: readonly PuntoGrafico[], linea: number, lado: Lado): ResumenSerie {
  const valores = puntos.map((p) => p.valor);
  let total = 0;
  let mins = 0;
  for (const p of puntos) {
    if (p.valor === null || p.minutos <= 0) continue;
    total += p.valor;
    mins += p.minutos;
  }
  const nums = valores.filter((v): v is number => v !== null);
  return {
    hit: hitRate(valores, linea, lado),
    partidos: puntos.length,
    titularidades: puntos.filter((p) => p.es_titular).length,
    promedio: promedio(valores),
    p90: mins > 0 ? (total / mins) * 90 : null,
    minutosMedios: puntos.length ? puntos.reduce((a, p) => a + p.minutos, 0) / puntos.length : null,
    maximo: nums.length ? Math.max(...nums) : null,
  };
}

// ---------- Racha vs Realidad ---------------------------------------------------------

export interface TramoRacha {
  etiqueta: "U5" | "U10" | "Temporada";
  hit: HitRate;
  p90: number | null;
  partidos: number;
}

export interface Divergencia {
  nivel: "aviso" | "info";
  mensaje: string;
}

export interface RachaFicha {
  tramos: TramoRacha[];
  racha: RachaVsRealidad;
  divergencias: Divergencia[];
}

/** Umbral de divergencia de P90 (U5 frente a temporada): ±40 %. */
export const UMBRAL_P90 = 0.4;

/**
 * U5 vs U10 vs Temporada (siempre temporada actual) con los filtros de condición y
 * titularidad aplicados. Avisa si la racha diverge de la temporada.
 */
export function rachaFicha(
  filasActual: readonly StatsJugadorPartido[],
  f: Pick<FiltrosFicha, "mercado" | "linea" | "lado" | "condicion" | "soloTitular"> & { alcance?: AlcanceCompeticion },
  temporadaActual: string,
  tipos?: TiposCompeticion | null,
): RachaFicha {
  const temporada = filtrarFilasJugador(
    filasActual,
    { ventana: "temporada", condicion: f.condicion, titular: f.soloTitular ? "titular" : "todos", alcance: f.alcance ?? "liga" },
    contextoFiltro(temporadaActual, tipos),
  );
  const valores = temporada.map((s) => valorMercadoJugador(s, f.mercado));
  const racha = rachaVsRealidad(valores, f.linea, f.lado);
  const tramo = (etiqueta: TramoRacha["etiqueta"], filas: StatsJugadorPartido[], hit: HitRate): TramoRacha => ({
    etiqueta,
    hit,
    p90: p90(filas, f.mercado),
    partidos: filas.length,
  });
  const tramos = [
    tramo("U5", temporada.slice(0, 5), racha.u5),
    tramo("U10", temporada.slice(0, 10), racha.u10),
    tramo("Temporada", temporada, racha.temporada),
  ];
  const divergencias: Divergencia[] = [];
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  if (racha.rachaInflada && racha.u5.tasa !== null && racha.temporada.tasa !== null) {
    divergencias.push({
      nivel: "aviso",
      mensaje: `La racha U5 (${pct(racha.u5.tasa)}) está muy por encima de su temporada (${pct(racha.temporada.tasa)}): no la tomes como su nivel real.`,
    });
  } else if (racha.diferenciaU5 !== null && racha.diferenciaU5 <= -0.25 && racha.u5.tasa !== null && racha.temporada.tasa !== null) {
    divergencias.push({
      nivel: "info",
      mensaje: `Racha fría: U5 ${pct(racha.u5.tasa)} frente a ${pct(racha.temporada.tasa)} en la temporada.`,
    });
  }
  if (racha.rachaFloja) {
    divergencias.push({ nivel: "aviso", mensaje: `Solo ${racha.aciertosUltimos7}/7 en los últimos 7 partidos con dato.` });
  }
  const [u5, , temp] = tramos;
  if (u5.p90 !== null && temp.p90 !== null && temp.p90 > 0 && u5.partidos >= 3) {
    const rel = u5.p90 / temp.p90 - 1;
    if (Math.abs(rel) >= UMBRAL_P90) {
      divergencias.push({
        nivel: rel > 0 ? "aviso" : "info",
        mensaje: `P90 U5 un ${Math.round(Math.abs(rel) * 100)} % ${rel > 0 ? "por encima" : "por debajo"} de su P90 de temporada.`,
      });
    }
  }
  if (temporada.length > 0 && temporada.length < 5) {
    divergencias.push({ nivel: "info", mensaje: `Muestra corta: ${temporada.length} partidos con estos filtros.` });
  }
  return { tramos, racha, divergencias };
}

/** Escala Y con pasos redondos (1, 2, 5, 10…) y como máximo como mucho 6 intervalos. */
export function escalaY(maximo: number): { techo: number; ticks: number[] } {
  const pasos = [1, 2, 5, 10, 20, 25, 50, 100];
  const paso = pasos.find((p) => Math.ceil(maximo / p) <= 6) ?? Math.ceil(maximo / 5);
  const techo = Math.max(paso, Math.ceil(maximo / paso) * paso);
  const ticks: number[] = [];
  for (let v = 0; v <= techo; v += paso) ticks.push(v);
  return { techo, ticks };
}
