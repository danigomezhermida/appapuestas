/**
 * Configuración de banca y stakes (PLAN §5.3). Misma forma que se guarda en
 * localStorage y en `preferencias_usuario.banca` (jsonb).
 */

export interface TramoStake {
  /** EV mínimo del tramo como fracción (0.05 = 5 %). */
  ev_min: number;
  /** Stake en unidades. */
  stake_u: number;
}

export interface TopeMercado {
  /** Clave de mercado (CONTRACTS §4). */
  mercado: string;
  max_u: number;
}

export type ModoUnidad = "auto_pct" | "manual_eur";
export type ModoTopeDiario = "unidades" | "pct_bank";

export interface BancaConfig {
  bank_eur: number;
  unidad_modo: ModoUnidad;
  /** % del bank por unidad en modo automático (1 conservador · 2 estándar · 3 agresivo). */
  unidad_pct: number;
  /** € por unidad en modo manual. */
  unidad_eur_manual: number;
  tope_diario_modo: ModoTopeDiario;
  tope_diario_u: number;
  /** % del bank. */
  tope_diario_pct: number;
  /** Tramos de stake por EV (orden ascendente por ev_min). */
  tramos: TramoStake[];
  topes_mercado: TopeMercado[];
  /** Filtros anti-sesgo. */
  cuota_minima: number;
  /** Fracción (0.05 = 5 %). */
  ev_minimo: number;
  /** Puntos porcentuales (10 = 10 pt). */
  discrepancia_max_pt: number;
  /** Tramo de baja confianza (fracciones). */
  tramo_bajo_min: number;
  tramo_bajo_max: number;
}

export const PERFILES_UNIDAD: { pct: number; etiqueta: string; descripcion: string }[] = [
  { pct: 1, etiqueta: "Conservador", descripcion: "1 % del bank por unidad" },
  { pct: 2, etiqueta: "Estándar", descripcion: "2 % del bank por unidad" },
  { pct: 3, etiqueta: "Agresivo", descripcion: "3 % del bank por unidad" },
];

export const BANCA_POR_DEFECTO: Readonly<BancaConfig> = Object.freeze({
  bank_eur: 500,
  unidad_modo: "auto_pct",
  unidad_pct: 2,
  unidad_eur_manual: 10,
  tope_diario_modo: "unidades",
  tope_diario_u: 5,
  tope_diario_pct: 10,
  tramos: [
    { ev_min: 0.05, stake_u: 0.25 },
    { ev_min: 0.07, stake_u: 0.5 },
    { ev_min: 0.09, stake_u: 0.75 },
    { ev_min: 0.12, stake_u: 1 },
  ],
  topes_mercado: [{ mercado: "faltas_recibidas", max_u: 0.5 }],
  cuota_minima: 1.55,
  ev_minimo: 0.05,
  discrepancia_max_pt: 10,
  tramo_bajo_min: 0.48,
  tramo_bajo_max: 0.55,
} satisfies BancaConfig);

/** Copia profunda de los valores por defecto (botón «Restablecer»). */
export function restablecerBanca(): BancaConfig {
  return {
    ...BANCA_POR_DEFECTO,
    tramos: BANCA_POR_DEFECTO.tramos.map((t) => ({ ...t })),
    topes_mercado: BANCA_POR_DEFECTO.topes_mercado.map((t) => ({ ...t })),
  };
}

function redondear(n: number, dec = 2): number {
  const f = 10 ** dec;
  return Math.round(n * f) / f;
}

/** Valor de 1u en €. Ej.: 500 € al 2 % → 10 €. */
export function valorUnidadEur(cfg: BancaConfig): number {
  const v = cfg.unidad_modo === "auto_pct" ? (cfg.bank_eur * cfg.unidad_pct) / 100 : cfg.unidad_eur_manual;
  return redondear(Math.max(0, v), 2);
}

/** Tope diario expresado en unidades. */
export function topeDiarioU(cfg: BancaConfig): number {
  if (cfg.tope_diario_modo === "unidades") return Math.max(0, cfg.tope_diario_u);
  const u = valorUnidadEur(cfg);
  if (u <= 0) return 0;
  return redondear((cfg.bank_eur * cfg.tope_diario_pct) / 100 / u, 2);
}

export function topeDiarioEur(cfg: BancaConfig): number {
  return redondear(topeDiarioU(cfg) * valorUnidadEur(cfg), 2);
}

export interface ErrorBanca {
  campo: keyof BancaConfig | `tramos.${number}` | `topes_mercado.${number}`;
  mensaje: string;
}

function finito(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** Valida una configuración y devuelve la lista de errores (vacía si es válida). */
export function validarBanca(cfg: BancaConfig): ErrorBanca[] {
  const e: ErrorBanca[] = [];
  if (!finito(cfg.bank_eur) || cfg.bank_eur <= 0) e.push({ campo: "bank_eur", mensaje: "El bank debe ser mayor que 0 €." });
  else if (cfg.bank_eur > 10_000_000) e.push({ campo: "bank_eur", mensaje: "El bank es demasiado alto." });
  if (cfg.unidad_modo !== "auto_pct" && cfg.unidad_modo !== "manual_eur")
    e.push({ campo: "unidad_modo", mensaje: "Modo de unidad no válido." });
  if (cfg.unidad_modo === "auto_pct" && (!finito(cfg.unidad_pct) || cfg.unidad_pct <= 0 || cfg.unidad_pct > 10))
    e.push({ campo: "unidad_pct", mensaje: "El % por unidad debe estar entre 0,1 y 10 %." });
  if (cfg.unidad_modo === "manual_eur") {
    if (!finito(cfg.unidad_eur_manual) || cfg.unidad_eur_manual <= 0)
      e.push({ campo: "unidad_eur_manual", mensaje: "La unidad debe ser mayor que 0 €." });
    else if (finito(cfg.bank_eur) && cfg.unidad_eur_manual > cfg.bank_eur)
      e.push({ campo: "unidad_eur_manual", mensaje: "La unidad no puede superar el bank." });
  }
  if (cfg.tope_diario_modo !== "unidades" && cfg.tope_diario_modo !== "pct_bank")
    e.push({ campo: "tope_diario_modo", mensaje: "Modo de tope diario no válido." });
  if (cfg.tope_diario_modo === "unidades" && (!finito(cfg.tope_diario_u) || cfg.tope_diario_u <= 0 || cfg.tope_diario_u > 100))
    e.push({ campo: "tope_diario_u", mensaje: "El tope diario debe estar entre 0 y 100u." });
  if (cfg.tope_diario_modo === "pct_bank" && (!finito(cfg.tope_diario_pct) || cfg.tope_diario_pct <= 0 || cfg.tope_diario_pct > 100))
    e.push({ campo: "tope_diario_pct", mensaje: "El tope diario debe estar entre 0 y 100 % del bank." });
  if (!Array.isArray(cfg.tramos) || cfg.tramos.length === 0) {
    e.push({ campo: "tramos", mensaje: "Define al menos un tramo de stake." });
  } else {
    cfg.tramos.forEach((t, i) => {
      if (!finito(t.ev_min) || t.ev_min < 0 || t.ev_min > 1)
        e.push({ campo: `tramos.${i}`, mensaje: `Tramo ${i + 1}: el EV mínimo debe estar entre 0 y 100 %.` });
      if (!finito(t.stake_u) || t.stake_u < 0 || t.stake_u > 20)
        e.push({ campo: `tramos.${i}`, mensaje: `Tramo ${i + 1}: el stake debe estar entre 0 y 20u.` });
      if (i > 0 && finito(t.ev_min) && finito(cfg.tramos[i - 1].ev_min) && t.ev_min <= cfg.tramos[i - 1].ev_min)
        e.push({ campo: `tramos.${i}`, mensaje: `Tramo ${i + 1}: los EV mínimos deben ser crecientes.` });
    });
  }
  (cfg.topes_mercado ?? []).forEach((t, i) => {
    if (!t.mercado) e.push({ campo: `topes_mercado.${i}`, mensaje: `Tope ${i + 1}: elige un mercado.` });
    if (!finito(t.max_u) || t.max_u < 0 || t.max_u > 20)
      e.push({ campo: `topes_mercado.${i}`, mensaje: `Tope ${i + 1}: el máximo debe estar entre 0 y 20u.` });
  });
  if (!finito(cfg.cuota_minima) || cfg.cuota_minima < 1.01 || cfg.cuota_minima > 50)
    e.push({ campo: "cuota_minima", mensaje: "La cuota mínima debe estar entre 1,01 y 50." });
  if (!finito(cfg.ev_minimo) || cfg.ev_minimo < 0 || cfg.ev_minimo > 1)
    e.push({ campo: "ev_minimo", mensaje: "El EV mínimo debe estar entre 0 y 100 %." });
  if (!finito(cfg.discrepancia_max_pt) || cfg.discrepancia_max_pt <= 0 || cfg.discrepancia_max_pt > 100)
    e.push({ campo: "discrepancia_max_pt", mensaje: "La discrepancia máxima debe estar entre 0 y 100 pt." });
  if (
    !finito(cfg.tramo_bajo_min) ||
    !finito(cfg.tramo_bajo_max) ||
    cfg.tramo_bajo_min < 0 ||
    cfg.tramo_bajo_max > 1 ||
    cfg.tramo_bajo_min >= cfg.tramo_bajo_max
  )
    e.push({ campo: "tramo_bajo_min", mensaje: "El tramo de baja confianza debe cumplir 0 ≤ desde < hasta ≤ 100 %." });
  return e;
}

export function esBancaValida(cfg: BancaConfig): boolean {
  return validarBanca(cfg).length === 0;
}

/**
 * Normaliza un objeto desconocido (localStorage, jsonb) a BancaConfig: los campos ausentes
 * o con tipo incorrecto toman el valor por defecto; los tramos se ordenan por EV.
 */
export function normalizarBanca(raw: unknown): BancaConfig {
  const d = restablecerBanca();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;
  const n = (k: keyof BancaConfig): number => (finito(r[k]) ? (r[k] as number) : (d[k] as number));
  const tramos = Array.isArray(r.tramos)
    ? (r.tramos as unknown[])
        .filter((t): t is TramoStake => !!t && typeof t === "object" && finito((t as TramoStake).ev_min) && finito((t as TramoStake).stake_u))
        .map((t) => ({ ev_min: t.ev_min, stake_u: t.stake_u }))
        .sort((a, b) => a.ev_min - b.ev_min)
    : d.tramos;
  const topes = Array.isArray(r.topes_mercado)
    ? (r.topes_mercado as unknown[])
        .filter((t): t is TopeMercado => !!t && typeof t === "object" && typeof (t as TopeMercado).mercado === "string" && finito((t as TopeMercado).max_u))
        .map((t) => ({ mercado: t.mercado, max_u: t.max_u }))
    : d.topes_mercado;
  return {
    bank_eur: n("bank_eur"),
    unidad_modo: r.unidad_modo === "manual_eur" || r.unidad_modo === "auto_pct" ? r.unidad_modo : d.unidad_modo,
    unidad_pct: n("unidad_pct"),
    unidad_eur_manual: n("unidad_eur_manual"),
    tope_diario_modo:
      r.tope_diario_modo === "unidades" || r.tope_diario_modo === "pct_bank" ? r.tope_diario_modo : d.tope_diario_modo,
    tope_diario_u: n("tope_diario_u"),
    tope_diario_pct: n("tope_diario_pct"),
    tramos: tramos.length ? tramos : d.tramos,
    topes_mercado: topes,
    cuota_minima: n("cuota_minima"),
    ev_minimo: n("ev_minimo"),
    discrepancia_max_pt: n("discrepancia_max_pt"),
    tramo_bajo_min: n("tramo_bajo_min"),
    tramo_bajo_max: n("tramo_bajo_max"),
  };
}
