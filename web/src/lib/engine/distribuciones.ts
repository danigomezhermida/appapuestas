/**
 * Distribuciones de conteo para el motor de probabilidad (PLAN §5.1).
 * Poisson y Binomial Negativa (parametrizada por media μ y tamaño r: Var = μ + μ²/r = φ·μ).
 */

export type TipoDistribucion = "poisson" | "binomial_negativa";

export interface Distribucion {
  tipo: TipoDistribucion;
  /** Media μ. */
  mu: number;
  /** Sobredispersión φ = Var/μ usada (1 para Poisson). */
  phi: number;
  /** Tamaño r de la Binomial Negativa (null en Poisson). */
  r: number | null;
}

/** Umbrales del modelo: φ ≤ 1,15 ⇒ Poisson; φ se limita a 3. */
export const PHI_POISSON_MAX = 1.15;
export const PHI_MAX = 3;

export function poissonPmf(k: number, mu: number): number {
  if (k < 0 || !Number.isInteger(k)) return 0;
  if (mu <= 0) return k === 0 ? 1 : 0;
  // log-espacio para estabilidad
  let logFact = 0;
  for (let i = 2; i <= k; i++) logFact += Math.log(i);
  return Math.exp(-mu + k * Math.log(mu) - logFact);
}

/** P(X ≤ k) para Poisson(μ). */
export function poissonCdf(k: number, mu: number): number {
  if (k < 0) return 0;
  if (mu <= 0) return 1;
  const kk = Math.floor(k);
  let pmf = Math.exp(-mu);
  let acc = pmf;
  for (let i = 1; i <= kk; i++) {
    pmf = (pmf * mu) / i;
    acc += pmf;
  }
  return Math.min(1, acc);
}

/** PMF de la Binomial Negativa con media μ y tamaño r. */
export function nbPmf(k: number, mu: number, r: number): number {
  if (k < 0 || !Number.isInteger(k)) return 0;
  if (mu <= 0) return k === 0 ? 1 : 0;
  const q = mu / (r + mu); // prob. "éxito" en la parametrización por conteo
  let pmf = Math.pow(r / (r + mu), r);
  for (let i = 0; i < k; i++) pmf = (pmf * (i + r) * q) / (i + 1);
  return pmf;
}

/** P(X ≤ k) para NB(μ, r). */
export function nbCdf(k: number, mu: number, r: number): number {
  if (k < 0) return 0;
  if (mu <= 0) return 1;
  const kk = Math.floor(k);
  const q = mu / (r + mu);
  let pmf = Math.pow(r / (r + mu), r);
  let acc = pmf;
  for (let i = 0; i < kk; i++) {
    pmf = (pmf * (i + r) * q) / (i + 1);
    acc += pmf;
  }
  return Math.min(1, acc);
}

/** Elige Poisson o NB según φ (φ ≤ 1,15 ⇒ Poisson; si no NB con r = μ/(φ−1), φ ≤ 3). */
export function elegirDistribucion(mu: number, phi: number): Distribucion {
  const m = Math.max(0, Number.isFinite(mu) ? mu : 0);
  const f = Number.isFinite(phi) ? Math.min(PHI_MAX, Math.max(1, phi)) : 1;
  if (f <= PHI_POISSON_MAX || m === 0) return { tipo: "poisson", mu: m, phi: 1, r: null };
  return { tipo: "binomial_negativa", mu: m, phi: f, r: m / (f - 1) };
}

export function cdf(d: Distribucion, k: number): number {
  return d.tipo === "poisson" || d.r === null ? poissonCdf(k, d.mu) : nbCdf(k, d.mu, d.r);
}

export function pmf(d: Distribucion, k: number): number {
  return d.tipo === "poisson" || d.r === null ? poissonPmf(k, d.mu) : nbPmf(k, d.mu, d.r);
}

/** P(X > línea). Para x.5 = 1 − F(⌊línea⌋); para entera excluye el empate (push). */
export function probMas(d: Distribucion, linea: number): number {
  return clamp01(1 - cdf(d, Math.floor(linea)));
}

/** P(X < línea) = F(⌈línea⌉ − 1). */
export function probMenos(d: Distribucion, linea: number): number {
  return clamp01(cdf(d, Math.ceil(linea) - 1));
}

/** P(X = línea) si la línea es entera (push), si no 0. */
export function probPush(d: Distribucion, linea: number): number {
  return Number.isInteger(linea) ? pmf(d, linea) : 0;
}

export function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/**
 * Estima la sobredispersión φ con el estadístico de Pearson escalado por exposición:
 *   φ = Σ (xᵢ − eᵢ)² / eᵢ / (n − 1),  eᵢ = tasa · exposiciónᵢ
 * donde la tasa se estima con los propios datos (Σx / Σexposición).
 * Con menos de 4 observaciones o media nula devuelve 1 (sin evidencia de sobredispersión).
 *
 * `exposicionMinima` descarta observaciones de exposición baja (p. ej. un cameo de 1′):
 * con eᵢ ≈ 0,02 un único evento aportaría ~40 a χ² y dispararía φ hasta el tope.
 */
export function estimarDispersion(
  conteos: readonly number[],
  exposiciones?: readonly number[],
  exposicionMinima = 0,
): number {
  const exp0 = exposiciones ?? conteos.map(() => 1);
  const xs: number[] = [];
  const exp: number[] = [];
  for (let i = 0; i < conteos.length; i++) {
    const e = exp0[i];
    if (!Number.isFinite(e) || e <= 0 || e < exposicionMinima || !Number.isFinite(conteos[i])) continue;
    xs.push(conteos[i]);
    exp.push(e);
  }
  const n = xs.length;
  if (n < 4) return 1;
  let sx = 0;
  let se = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    se += exp[i];
  }
  if (sx <= 0 || se <= 0) return 1;
  const tasa = sx / se;
  let chi = 0;
  let validos = 0;
  for (let i = 0; i < n; i++) {
    const e = tasa * exp[i];
    if (e <= 0) continue;
    chi += (xs[i] - e) ** 2 / e;
    validos++;
  }
  if (validos < 4) return 1;
  return chi / (validos - 1);
}
