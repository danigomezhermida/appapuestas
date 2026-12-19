/**
 * Utilidades de fecha en la zona Europe/Madrid (la app muestra siempre hora peninsular).
 * Todas las fechas de la BD son UTC (timestamptz); aquí se convierten a fecha "civil" de Madrid.
 */
export const ZONA = "Europe/Madrid";

const fmtPartes = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

interface PartesFecha {
  y: number;
  m: number;
  d: number;
  h: number;
  min: number;
  s: number;
}

function partesMadrid(fecha: Date): PartesFecha {
  const p: Record<string, string> = {};
  for (const part of fmtPartes.formatToParts(fecha)) p[part.type] = part.value;
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    h: Number(p.hour) % 24,
    min: Number(p.minute),
    s: Number(p.second),
  };
}

function aDate(f: Date | string | number): Date {
  return f instanceof Date ? f : new Date(f);
}

/** Fecha civil de Madrid 'YYYY-MM-DD' para un instante dado. */
export function fechaMadrid(f: Date | string | number): string {
  const p = partesMadrid(aDate(f));
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** Desfase (ms) de Madrid respecto a UTC en un instante dado (+1h invierno, +2h verano). */
export function desfaseMadridMs(f: Date | string | number): number {
  const d = aDate(f);
  const p = partesMadrid(d);
  const comoUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return comoUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** Convierte una hora "de pared" de Madrid a instante UTC. */
export function madridAUtc(y: number, m: number, d: number, h = 0, min = 0): Date {
  const guess = Date.UTC(y, m - 1, d, h, min);
  let utc = guess - desfaseMadridMs(guess);
  // Segunda pasada por si el cambio de hora cae entre guess y utc.
  utc = guess - desfaseMadridMs(utc);
  return new Date(utc);
}

/** Parsea 'YYYY-MM-DD' → {y,m,d}. Lanza si el formato no es válido. */
export function parseFechaCivil(fecha: string): { y: number; m: number; d: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) throw new Error(`Fecha inválida: ${fecha}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

export function esFechaCivil(fecha: string | null | undefined): fecha is string {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const { y, m, d } = parseFechaCivil(fecha);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Suma días a una fecha civil 'YYYY-MM-DD'. */
export function sumarDias(fecha: string, dias: number): string {
  const { y, m, d } = parseFechaCivil(fecha);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}

/** Diferencia en días civiles (b − a). */
export function diferenciaDias(a: string, b: string): number {
  const pa = parseFechaCivil(a);
  const pb = parseFechaCivil(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

/** Rango UTC [desde, hasta) que cubre el día civil de Madrid indicado. */
export function rangoDiaMadrid(fecha: string): { desde: string; hasta: string } {
  const { y, m, d } = parseFechaCivil(fecha);
  const sig = parseFechaCivil(sumarDias(fecha, 1));
  return {
    desde: madridAUtc(y, m, d).toISOString(),
    hasta: madridAUtc(sig.y, sig.m, sig.d).toISOString(),
  };
}

/** Rango UTC [desde, hasta) desde el inicio de `fechaDesde` hasta el final de `fechaHasta` (Madrid). */
export function rangoDiasMadrid(fechaDesde: string, fechaHasta: string): { desde: string; hasta: string } {
  return { desde: rangoDiaMadrid(fechaDesde).desde, hasta: rangoDiaMadrid(fechaHasta).hasta };
}

/** Día de la semana (0=domingo) de una fecha civil. */
export function diaSemana(fecha: string): number {
  const { y, m, d } = parseFechaCivil(fecha);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
