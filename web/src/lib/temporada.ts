/**
 * Temporadas en formato 'YYYY-YY' (CONTRACTS §2).
 *  - Temporada actual de una liga = la `temporada` máxima presente en `partidos` para esa liga.
 *  - Sin datos: por fecha → mes ≥ 7 ⇒ `Y-(Y+1)`, si no `(Y-1)-Y`.
 *  - La app usa SIEMPRE la actual por defecto; la anterior sólo con selector explícito.
 */
import { fechaMadrid } from "./fechas";

export const RE_TEMPORADA = /^\d{4}-\d{2}$/;

export function esTemporadaValida(t: string | null | undefined): t is string {
  if (!t || !RE_TEMPORADA.test(t)) return false;
  const inicio = Number(t.slice(0, 4));
  const fin = Number(t.slice(5, 7));
  return (inicio + 1) % 100 === fin;
}

/** Construye la temporada que empieza en el año `y` → '2026-27'. */
export function temporadaDesdeAnio(y: number): string {
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

export function anioInicio(t: string): number {
  if (!esTemporadaValida(t)) throw new Error(`Temporada inválida: ${t}`);
  return Number(t.slice(0, 4));
}

/** Temporada por fecha (calendario de Madrid): mes ≥ 7 ⇒ Y-(Y+1); si no (Y-1)-Y. */
export function temporadaPorFecha(fecha: Date | string | number = new Date()): string {
  const civil = fechaMadrid(fecha);
  const y = Number(civil.slice(0, 4));
  const m = Number(civil.slice(5, 7));
  return temporadaDesdeAnio(m >= 7 ? y : y - 1);
}

export function temporadaAnterior(t: string): string {
  return temporadaDesdeAnio(anioInicio(t) - 1);
}

export function temporadaSiguiente(t: string): string {
  return temporadaDesdeAnio(anioInicio(t) + 1);
}

/** Orden cronológico (negativo si a < b). */
export function compararTemporadas(a: string, b: string): number {
  return anioInicio(a) - anioInicio(b);
}

/**
 * Temporada actual de una liga: máxima entre las presentes en `partidos`;
 * si no hay ninguna válida, se deduce de la fecha.
 */
export function temporadaActual(
  temporadasPresentes: readonly (string | null | undefined)[],
  fecha: Date | string | number = new Date(),
): string {
  const validas = temporadasPresentes.filter(esTemporadaValida);
  if (validas.length === 0) return temporadaPorFecha(fecha);
  return validas.reduce((max, t) => (compararTemporadas(t, max) > 0 ? t : max));
}

/** FotMob usa '2026/2027' → '2026-27'. También acepta '2026/27' y '2026-27'. */
export function normalizarTemporada(raw: string): string {
  const m = /^(\d{4})\s*[/-]\s*(\d{2}|\d{4})$/.exec(raw.trim());
  if (!m) throw new Error(`Temporada no reconocida: ${raw}`);
  const t = temporadaDesdeAnio(Number(m[1]));
  const fin = m[2].length === 4 ? Number(m[2]) % 100 : Number(m[2]);
  if ((Number(m[1]) + 1) % 100 !== fin) throw new Error(`Temporada no consecutiva: ${raw}`);
  return t;
}

/** Etiqueta UI: '2026-27' → '2026/27'. */
export function etiquetaTemporada(t: string): string {
  return t.replace("-", "/");
}
