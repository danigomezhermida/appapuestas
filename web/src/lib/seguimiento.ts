/**
 * Lógica pura de /seguimiento (PLAN §6, Fase 4): KPIs, filtros, orden, estado del once y
 * exportación CSV de las líneas seguidas en el dispositivo.
 *
 * Reglas de los KPIs:
 *  · Pendientes / verdes / rojas / anuladas: cuentan todas las líneas (con o sin cuota).
 *  · Apostado, beneficio y yield: SÓLO líneas resueltas en verde o roja con `cuota_manual`
 *    y `stake_u > 0`. Las anuladas devuelven el stake (beneficio 0) y no cuentan como apostado.
 *  · Verde: stake × (cuota − 1) · Roja: −stake · Yield = beneficio_u / apostado_u.
 *  · € de líneas resueltas: el `stake_eur` guardado al seguirlas (la unidad de entonces);
 *    si falta, stake_u × unidad actual. € de líneas pendientes: stake_u × unidad actual.
 */
import { formatLineaMercado } from "./format";
import { etiquetaMercado } from "./mercados";
import { normalizarTexto } from "./data/fuente";
import type { ContextoLinea, LineaSeguida } from "./storage/lineas";
import type { EstadoLinea, TipoObjetivo } from "./types";

// ---------- Estado del once -------------------------------------------------------------

export type EstadoOnceLinea =
  | "oficial_titular"
  | "oficial_suplente"
  | "previsto_titular"
  | "previsto_suplente"
  | "no_convocado"
  | "fuera_previsto"
  | "sin_once";

export const ETIQUETA_ONCE: Record<
  EstadoOnceLinea,
  { texto: string; tono: "verde" | "info" | "aviso" | "rojo" | "neutro"; ayuda: string }
> = {
  oficial_titular: { texto: "Oficial titular", tono: "verde", ayuda: "Titular en el once oficial." },
  oficial_suplente: { texto: "Suplente", tono: "aviso", ayuda: "Suplente en el once oficial." },
  previsto_titular: { texto: "Previsto titular", tono: "info", ayuda: "Titular en el once previsto (puede cambiar)." },
  previsto_suplente: { texto: "Suplente (previsto)", tono: "aviso", ayuda: "Suplente en el once previsto (puede cambiar)." },
  no_convocado: { texto: "No convocado", tono: "rojo", ayuda: "No aparece en la convocatoria oficial." },
  fuera_previsto: { texto: "Fuera del previsto", tono: "aviso", ayuda: "No aparece en el once previsto." },
  sin_once: { texto: "Sin once aún", tono: "neutro", ayuda: "Todavía no hay once previsto ni oficial." },
};

export interface FilaOnceMin {
  equipo_id: number;
  jugador_id: number;
  es_titular: boolean;
  tipo: "previsto" | "oficial";
}

/** Estado del jugador en los onces (previstos u oficiales) de un partido. */
export function estadoOnceJugador(onces: readonly FilaOnceMin[], jugadorId: number, equipoId: number | null): EstadoOnceLinea {
  const fila = onces.find((o) => o.jugador_id === jugadorId);
  if (fila) return `${fila.tipo}_${fila.es_titular ? "titular" : "suplente"}`;
  const delEquipo = equipoId === null ? [] : onces.filter((o) => o.equipo_id === equipoId);
  if (!delEquipo.length) return "sin_once";
  return delEquipo.some((o) => o.tipo === "oficial") ? "no_convocado" : "fuera_previsto";
}

// ---------- Importes ---------------------------------------------------------------------

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** ¿Cuenta para apostado/beneficio/yield? (resuelta verde/roja con cuota y stake > 0) */
export function cuentaParaYield(l: Pick<LineaSeguida, "estado" | "cuota_manual" | "stake_u">): boolean {
  return (
    (l.estado === "verde" || l.estado === "rojo") && l.cuota_manual !== null && l.cuota_manual > 1 && l.stake_u !== null && l.stake_u > 0
  );
}

/** € de la línea: guardado si está resuelta, recalculado con la unidad actual si está pendiente. */
export function stakeEurLinea(l: Pick<LineaSeguida, "estado" | "stake_u" | "stake_eur">, unidadEur: number): number | null {
  if (l.stake_u === null || l.stake_u <= 0) return null;
  if (l.estado !== "pendiente" && l.stake_eur !== null) return l.stake_eur;
  return r2(l.stake_u * unidadEur);
}

/** Beneficio de una línea resuelta con cuota y stake (null si no cuenta). Anulada → 0. */
export function beneficioLinea(
  l: Pick<LineaSeguida, "estado" | "cuota_manual" | "stake_u" | "stake_eur">,
  unidadEur: number,
): { u: number; eur: number } | null {
  if (l.estado === "anulada" && l.stake_u && l.cuota_manual) return { u: 0, eur: 0 };
  if (!cuentaParaYield(l)) return null;
  const u = l.estado === "verde" ? l.stake_u! * (l.cuota_manual! - 1) : -l.stake_u!;
  const eurStake = stakeEurLinea(l, unidadEur) ?? 0;
  const eur = l.estado === "verde" ? eurStake * (l.cuota_manual! - 1) : -eurStake;
  return { u: r2(u), eur: r2(eur) };
}

export interface KpisSeguimiento {
  total: number;
  pendientes: number;
  verdes: number;
  rojas: number;
  anuladas: number;
  /** Líneas resueltas (verde/roja) con cuota y stake. */
  conApuesta: number;
  apostado_u: number;
  apostado_eur: number;
  beneficio_u: number;
  beneficio_eur: number;
  /** beneficio_u / apostado_u; null sin apuestas resueltas. */
  yield: number | null;
  /** Stake comprometido en líneas pendientes con cuota. */
  pendiente_u: number;
  pendiente_eur: number;
}

export function calcularKpis(lineas: readonly LineaSeguida[], unidadEur: number): KpisSeguimiento {
  const k: KpisSeguimiento = {
    total: lineas.length,
    pendientes: 0,
    verdes: 0,
    rojas: 0,
    anuladas: 0,
    conApuesta: 0,
    apostado_u: 0,
    apostado_eur: 0,
    beneficio_u: 0,
    beneficio_eur: 0,
    yield: null,
    pendiente_u: 0,
    pendiente_eur: 0,
  };
  for (const l of lineas) {
    if (l.estado === "pendiente") {
      k.pendientes++;
      if (l.cuota_manual && l.stake_u && l.stake_u > 0) {
        k.pendiente_u += l.stake_u;
        k.pendiente_eur += stakeEurLinea(l, unidadEur) ?? 0;
      }
    } else if (l.estado === "verde") k.verdes++;
    else if (l.estado === "rojo") k.rojas++;
    else if (l.estado === "anulada") k.anuladas++;
    if (cuentaParaYield(l)) {
      const b = beneficioLinea(l, unidadEur)!;
      k.conApuesta++;
      k.apostado_u += l.stake_u!;
      k.apostado_eur += stakeEurLinea(l, unidadEur) ?? 0;
      k.beneficio_u += b.u;
      k.beneficio_eur += b.eur;
    }
  }
  k.apostado_u = r2(k.apostado_u);
  k.apostado_eur = r2(k.apostado_eur);
  k.beneficio_u = r2(k.beneficio_u);
  k.beneficio_eur = r2(k.beneficio_eur);
  k.pendiente_u = r2(k.pendiente_u);
  k.pendiente_eur = r2(k.pendiente_eur);
  k.yield = k.apostado_u > 0 ? k.beneficio_u / k.apostado_u : null;
  return k;
}

// ---------- Filtros y orden ----------------------------------------------------------------

export type FiltroEstadoLinea = "todos" | EstadoLinea;
export type FiltroObjetivoLinea = "todos" | TipoObjetivo;

export interface FiltrosSeguimiento {
  estado: FiltroEstadoLinea;
  objetivo: FiltroObjetivoLinea;
  texto: string;
}

export const FILTROS_SEGUIMIENTO_DEFECTO: FiltrosSeguimiento = { estado: "todos", objetivo: "todos", texto: "" };

export const OPCIONES_ESTADO: { clave: FiltroEstadoLinea; etiqueta: string }[] = [
  { clave: "todos", etiqueta: "Todas" },
  { clave: "pendiente", etiqueta: "Pendientes" },
  { clave: "verde", etiqueta: "Verdes" },
  { clave: "rojo", etiqueta: "Rojas" },
  { clave: "anulada", etiqueta: "Anuladas" },
];

export const OPCIONES_OBJETIVO: { valor: FiltroObjetivoLinea; etiqueta: string }[] = [
  { valor: "todos", etiqueta: "Todos los objetivos" },
  { valor: "jugador", etiqueta: "Jugadores" },
  { valor: "equipo", etiqueta: "Equipos" },
  { valor: "partido", etiqueta: "Partidos (totales)" },
];

export function textoBusquedaLinea(l: LineaSeguida): string {
  return normalizarTexto(
    [l.contexto?.titulo, l.contexto?.subtitulo, etiquetaMercado(l.tipo_objetivo, l.mercado), l.nota].filter(Boolean).join(" "),
  );
}

export function filtrarLineas(lineas: readonly LineaSeguida[], f: FiltrosSeguimiento): LineaSeguida[] {
  const q = normalizarTexto(f.texto);
  return lineas.filter(
    (l) =>
      (f.estado === "todos" || l.estado === f.estado) &&
      (f.objetivo === "todos" || l.tipo_objetivo === f.objetivo) &&
      (!q || textoBusquedaLinea(l).includes(q)),
  );
}

/**
 * Orden de la pestaña de partidos: pendientes primero por hora de inicio (más cercana arriba),
 * después las resueltas de la más reciente a la más antigua.
 */
export function ordenarLineasPartido(lineas: readonly LineaSeguida[]): LineaSeguida[] {
  const fecha = (l: LineaSeguida) => l.contexto?.fecha_utc ?? l.creado_en;
  return [...lineas].sort((a, b) => {
    const pa = a.estado === "pendiente" ? 0 : 1;
    const pb = b.estado === "pendiente" ? 0 : 1;
    if (pa !== pb) return pa - pb;
    if (pa === 0) return fecha(a).localeCompare(fecha(b));
    return (b.resuelta_en ?? fecha(b)).localeCompare(a.resuelta_en ?? fecha(a));
  });
}

/** Radar: más recientes primero. */
export function ordenarLineasRadar(lineas: readonly LineaSeguida[]): LineaSeguida[] {
  return [...lineas].sort((a, b) => b.creado_en.localeCompare(a.creado_en));
}

// ---------- CSV -----------------------------------------------------------------------------

const ETIQUETA_ESTADO: Record<EstadoLinea, string> = { pendiente: "Pendiente", verde: "Verde", rojo: "Roja", anulada: "Anulada" };

function numCsv(n: number | null | undefined, dec: number): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return n.toFixed(dec).replace(".", ",");
}

/** Escapa una celda de texto: comillas si hace falta y neutraliza fórmulas (=, +, -, @). */
function txtCsv(s: string | null | undefined): string {
  let v = (s ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@\t]/.test(v)) v = `'${v}`;
  return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export const CABECERA_CSV = [
  "creada",
  "modo",
  "objetivo",
  "titulo",
  "partido",
  "fecha_partido",
  "mercado",
  "linea",
  "lado",
  "p_modelo",
  "cuota",
  "ev",
  "stake_u",
  "stake_eur",
  "estado",
  "valor_real",
  "beneficio_u",
  "beneficio_eur",
  "nota",
] as const;

/**
 * CSV para Excel en español: separador «;», coma decimal y BOM UTF-8.
 * p_modelo y ev como fracción (0,5532 = 55,32 %).
 */
export function lineasACsv(lineas: readonly LineaSeguida[], unidadEur: number): string {
  const filas = lineas.map((l) => {
    const b = beneficioLinea(l, unidadEur);
    return [
      txtCsv(l.creado_en),
      l.modo === "partido" ? "Partido" : "Radar",
      l.tipo_objetivo,
      txtCsv(l.contexto?.titulo ?? ""),
      txtCsv(l.contexto?.subtitulo ?? ""),
      txtCsv(l.contexto?.fecha_utc ?? ""),
      txtCsv(etiquetaMercado(l.tipo_objetivo, l.mercado)),
      numCsv(l.linea, 1),
      l.mercado === "btts" ? (l.lado === "mas" ? "Sí" : "No") : l.lado === "mas" ? "Más" : "Menos",
      numCsv(l.p_modelo, 4),
      numCsv(l.cuota_manual, 2),
      numCsv(l.ev_calculado, 4),
      numCsv(l.stake_u, 2),
      numCsv(stakeEurLinea(l, unidadEur), 2),
      ETIQUETA_ESTADO[l.estado],
      numCsv(l.valor_real, 1),
      numCsv(b?.u ?? null, 2),
      numCsv(b?.eur ?? null, 2),
      txtCsv(l.nota),
    ].join(";");
  });
  return "\uFEFF" + [CABECERA_CSV.join(";"), ...filas].join("\r\n") + "\r\n";
}

export function nombreArchivoCsv(ahora: Date = new Date()): string {
  return `futbol-valor-lineas-${ahora.toISOString().slice(0, 10)}.csv`;
}

// ---------- Contexto de líneas sincronizadas -------------------------------------------------

/** Datos mínimos del contexto en vivo (/api/seguimiento) para reconstruir el contexto local. */
export interface VivoParaContexto {
  sujeto: string | null;
  partido: { fecha_utc: string; local: { nombre: string }; visitante: { nombre: string } } | null;
}

/**
 * Las líneas descargadas de la cuenta no traen `contexto` (instantánea sólo-cliente): se
 * reconstruye con el mismo formato que la calculadora («Sujeto · Mercado · Línea»).
 * Devuelve null si la línea ya tiene contexto o faltan datos.
 */
export function contextoReconstruido(l: LineaSeguida, vivo: VivoParaContexto | null | undefined): ContextoLinea | null {
  if (l.contexto || !vivo?.sujeto) return null;
  const p = vivo.partido;
  return {
    titulo: `${vivo.sujeto} · ${etiquetaMercado(l.tipo_objetivo, l.mercado)} · ${formatLineaMercado(l.mercado, l.linea, l.lado)}`,
    subtitulo: l.modo === "partido" && p ? `${p.local.nombre} – ${p.visitante.nombre}` : "Radar fijo",
    fecha_utc: l.modo === "partido" && p ? p.fecha_utc : null,
    liga_id: null,
  };
}
