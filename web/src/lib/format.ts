/**
 * Formato de UI en es-ES (coma decimal) y fechas en Europe/Madrid.
 * Probabilidades internas en [0,1]; EV como fracción (0.072 = +7,2 %). Ver CONTRACTS §6.
 */
import { ZONA, fechaMadrid, sumarDias } from "./fechas";
import type { Lado } from "./types";

const LOCALE = "es-ES";

const cacheNum = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number, extra?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const k = `${min}|${max}|${JSON.stringify(extra ?? {})}`;
  let f = cacheNum.get(k);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: min, maximumFractionDigits: max, ...extra });
    cacheNum.set(k, f);
  }
  return f;
}

const GUION = "—";

function finito(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** Número con decimales fijos: 2.456 → '2,46'. Con agrupación de miles (es-ES agrupa a partir de 10 000). */
export function formatNumero(n: number | null | undefined, decimales = 1): string {
  if (!finito(n)) return GUION;
  return nf(decimales, decimales).format(n);
}

/** Número con hasta `max` decimales sin ceros sobrantes: 2.5 → '2,5', 3 → '3'. */
export function formatNumeroCompacto(n: number | null | undefined, max = 2): string {
  if (!finito(n)) return GUION;
  return nf(0, max).format(n);
}

/** Probabilidad [0,1] → '55,0 %'. */
export function formatPct(p: number | null | undefined, decimales = 1): string {
  if (!finito(p)) return GUION;
  return `${nf(decimales, decimales).format(p * 100)} %`;
}

/** Puntos porcentuales a partir de una diferencia de fracciones: 0.123 → '12,3 pt'. */
export function formatPuntos(diferencia: number | null | undefined, decimales = 1): string {
  if (!finito(diferencia)) return GUION;
  return `${nf(decimales, decimales).format(diferencia * 100)} pt`;
}

/** EV como fracción → '+7,8 %' / '−3,1 %'. */
export function formatEV(ev: number | null | undefined, decimales = 1): string {
  if (!finito(ev)) return GUION;
  const v = Math.round(ev * 100 * 10 ** decimales) / 10 ** decimales;
  const signo = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${signo}${nf(decimales, decimales).format(Math.abs(v))} %`;
}

/** Cuota decimal europea: 1.96 → '1,96'. */
export function formatCuota(c: number | null | undefined): string {
  if (!finito(c)) return GUION;
  return nf(2, 2).format(c);
}

/** Cuota mínima con valor: por encima de 100 no aporta información («> 100»). */
export function formatCuotaMinima(c: number | null | undefined): string {
  if (!finito(c)) return GUION;
  return c > 100 ? "> 100" : formatCuota(c);
}

/** Euros: 10 → '10,00 €'. */
export function formatEur(n: number | null | undefined, decimales = 2): string {
  if (!finito(n)) return GUION;
  return nf(decimales, decimales, { style: "currency", currency: "EUR" }).format(n);
}

/** Unidades de stake: 0.25 → '0,25u'. */
export function formatU(u: number | null | undefined): string {
  if (!finito(u)) return GUION;
  return `${nf(0, 2).format(u)}u`;
}

/** Línea de mercado: (0.5,'mas') → 'Más de 0,5'. */
export function formatLinea(linea: number, lado: Lado = "mas"): string {
  return `${lado === "mas" ? "Más de" : "Menos de"} ${nf(1, 1).format(linea)}`;
}

/** Línea estilo "N+": 0.5 → '1+', 2.5 → '3+' (lado más) / 'Menos de 2,5'. */
export function formatLineaCorta(linea: number, lado: Lado = "mas"): string {
  if (lado === "mas" && Math.abs(linea - Math.floor(linea) - 0.5) < 1e-9) return `${Math.ceil(linea)}+`;
  return lado === "mas" ? `+${nf(1, 1).format(linea)}` : `−${nf(1, 1).format(linea)}`;
}

/** Línea de un mercado concreto: BTTS se expresa como «Sí»/«No». */
export function formatLineaMercado(mercado: string, linea: number, lado: Lado = "mas"): string {
  if (mercado === "btts") return lado === "mas" ? "Sí" : "No";
  return formatLinea(linea, lado);
}

/** Récord: (7,10) → '7/10'. */
export function formatRecord(aciertos: number, total: number): string {
  return `${aciertos}/${total}`;
}

/**
 * Cuota máxima aceptada. La columna `cuota_manual` es numeric(6,2) (< 10 000), pero una
 * cuota > 1000 es casi siempre una coma olvidada ('196' por '1,96').
 */
export const CUOTA_MAXIMA = 1000;

/**
 * Parsea una cuota escrita por el usuario ('1,96', '1.96', ' 2 ') → número.
 * Devuelve null si no es una cuota decimal válida (1 < cuota ≤ CUOTA_MAXIMA).
 * Aquí el punto es SIEMPRE decimal (las cuotas no llevan separador de miles).
 */
export function parseCuota(texto: string | null | undefined): number | null {
  if (texto === null || texto === undefined) return null;
  const limpio = texto.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(limpio)) return null;
  const n = Number(limpio);
  if (!Number.isFinite(n) || n <= 1 || n > CUOTA_MAXIMA) return null;
  return n;
}

/**
 * Parsea un importe en euros escrito en es-ES, donde el punto es separador de miles:
 * '1.500' → 1500, '12.000,50' → 12000,5, '1,5' → 1,5. Un punto que no agrupa miles
 * ('1.5', '0.500', '10.25') se lee como decimal, igual que `parseDecimal`.
 */
export function parseImporte(texto: string | null | undefined): number | null {
  if (texto === null || texto === undefined) return null;
  const limpio = texto.trim().replace(/\s/g, "");
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(limpio)) {
    const n = Number(limpio.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return parseDecimal(limpio);
}

/** Parsea un número decimal es-ES o con punto. */
export function parseDecimal(texto: string | null | undefined): number | null {
  if (texto === null || texto === undefined) return null;
  const limpio = texto.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(limpio)) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

// ---------- Fechas (Europe/Madrid) --------------------------------------------

const fmtHora = new Intl.DateTimeFormat(LOCALE, { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fmtFechaCorta = new Intl.DateTimeFormat(LOCALE, { timeZone: ZONA, weekday: "short", day: "numeric", month: "short" });
const fmtFechaLarga = new Intl.DateTimeFormat(LOCALE, { timeZone: ZONA, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtDiaMes = new Intl.DateTimeFormat(LOCALE, { timeZone: ZONA, day: "2-digit", month: "2-digit" });

function aDate(f: Date | string | number): Date {
  return f instanceof Date ? f : new Date(f);
}

/** '21:00' */
export function formatHora(f: Date | string | number): string {
  return fmtHora.format(aDate(f));
}

/** 'sáb, 20 dic' */
export function formatFechaCorta(f: Date | string | number): string {
  return fmtFechaCorta.format(aDate(f));
}

/** 'sábado, 20 de diciembre de 2026' */
export function formatFechaLarga(f: Date | string | number): string {
  return fmtFechaLarga.format(aDate(f));
}

/** '20/12' */
export function formatDiaMes(f: Date | string | number): string {
  return fmtDiaMes.format(aDate(f));
}

/** 'sáb, 20 dic · 21:00' */
export function formatFechaHora(f: Date | string | number): string {
  return `${formatFechaCorta(f)} · ${formatHora(f)}`;
}

/** Fecha civil 'YYYY-MM-DD' (Madrid) como etiqueta relativa: 'Hoy', 'Mañana', 'Ayer' o 'sáb, 20 dic'. */
export function etiquetaDia(fechaCivil: string, ahora: Date | string | number): string {
  const hoy = fechaMadrid(ahora);
  if (fechaCivil === hoy) return "Hoy";
  if (fechaCivil === sumarDias(hoy, 1)) return "Mañana";
  if (fechaCivil === sumarDias(hoy, -1)) return "Ayer";
  // Mediodía UTC del día civil: siempre cae en el mismo día en Madrid.
  return formatFechaCorta(`${fechaCivil}T12:00:00Z`);
}

// ---------- Nombres ----------------------------------------------------------------

/** Abreviatura de 3 letras de un equipo para tiras compactas: 'Campodelta' → 'CAM'. */
export function abreviaturaEquipo(e: { nombre: string; nombre_corto?: string | null } | null | undefined): string {
  if (!e) return "—";
  const base = (e.nombre_corto?.trim() || e.nombre).replace(/[^\p{L}\p{N}]+/gu, "");
  return base.slice(0, 3).toLocaleUpperCase("es-ES") || "—";
}

/** Iniciales (máx. 2) de un nombre de persona: 'Jack Van der Brink' → 'JB'. */
export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter((p) => /^\p{Lu}/u.test(p));
  const usar = partes.length ? partes : nombre.trim().split(/\s+/);
  const ini = usar.length >= 2 ? usar[0][0] + usar[usar.length - 1][0] : (usar[0] ?? "?").slice(0, 2);
  return ini.toLocaleUpperCase("es-ES");
}

export const NOMBRE_POSICION: Record<string, string> = {
  POR: "Portero",
  DEF: "Defensa",
  MED: "Centrocampista",
  DEL: "Delantero",
};
