/**
 * Perfil de árbitro (PLAN §2.3 B, §6.4): medias por partido de la temporada frente a la media
 * de la liga (v_arbitro_temporada vs medias arbitrales de toda la liga).
 */
import type { MediasArbitrajeLiga } from "./data/fuente";
import type { VArbitroTemporada } from "./types";

export interface MetricaArbitro {
  clave: "faltas" | "amarillas" | "rojas" | "tarjetas" | "penaltis";
  etiqueta: string;
  valor: number | null;
  liga: number | null;
  /** Diferencia relativa frente a la liga (0.15 = +15 %); null sin referencia. */
  delta: number | null;
  decimales: number;
}

/** Umbral (relativo) a partir del cual se marca «por encima/debajo de la liga». */
export const UMBRAL_DELTA_ARBITRO = 0.1;

export function metricasArbitro(a: VArbitroTemporada | null | undefined, liga: MediasArbitrajeLiga | null | undefined): MetricaArbitro[] {
  const rel = (x: number | null | undefined, b: number | null | undefined) =>
    typeof x === "number" && typeof b === "number" && b > 0 ? x / b - 1 : null;
  const fila = (
    clave: MetricaArbitro["clave"],
    etiqueta: string,
    valor: number | null | undefined,
    ref: number | null | undefined,
    decimales: number,
  ): MetricaArbitro => ({ clave, etiqueta, valor: valor ?? null, liga: ref ?? null, delta: rel(valor, ref), decimales });
  return [
    fila("faltas", "Faltas", a?.faltas_pp, liga?.faltas_pp, 1),
    fila("amarillas", "Amarillas", a?.amarillas_pp, liga?.amarillas_pp, 2),
    fila("rojas", "Rojas", a?.rojas_pp, liga?.rojas_pp, 2),
    fila("tarjetas", "Tarjetas", a?.tarjetas_pp, liga?.tarjetas_pp, 2),
    fila("penaltis", "Penaltis", a?.penaltis_pp, liga?.penaltis_pp, 2),
  ];
}

/** Texto corto de la diferencia: «+12 % vs liga», «−8 % vs liga», «≈ liga». */
export function textoDelta(delta: number | null): string {
  if (delta === null) return "sin referencia";
  const pct = Math.round(delta * 100);
  if (Math.abs(delta) < 0.03) return "≈ media de la liga";
  return `${pct > 0 ? "+" : "−"}${Math.abs(pct)} % vs liga`;
}

/** Perfil global: «Tarjetero», «Permisivo» o «En la media» según las tarjetas por partido. */
export function perfilArbitro(m: readonly MetricaArbitro[]): { etiqueta: string; tono: "aviso" | "info" | "neutro" } | null {
  const t = m.find((x) => x.clave === "tarjetas");
  if (!t || t.delta === null) return null;
  if (t.delta >= UMBRAL_DELTA_ARBITRO) return { etiqueta: "Más tarjetas que la media", tono: "aviso" };
  if (t.delta <= -UMBRAL_DELTA_ARBITRO) return { etiqueta: "Menos tarjetas que la media", tono: "info" };
  return { etiqueta: "En la media de tarjetas", tono: "neutro" };
}
