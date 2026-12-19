/** PRNG determinista (mulberry32) + muestreadores. Sin dependencias. */

/** Hash de cadena → semilla de 32 bits (cyrb53 recortado). */
export function hashSemilla(...partes: (string | number)[]): number {
  const str = partes.join("|");
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 ^ h1) >>> 0;
}

export class Rng {
  private s: number;
  constructor(semilla: number) {
    this.s = semilla >>> 0;
  }

  static de(...partes: (string | number)[]): Rng {
    return new Rng(hashSemilla(...partes));
  }

  /** Uniforme [0,1). */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  uniforme(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  /** Entero en [a, b]. */
  entero(a: number, b: number): number {
    return a + Math.floor(this.next() * (b - a + 1));
  }

  bernoulli(p: number): boolean {
    return this.next() < p;
  }

  elegir<T>(xs: readonly T[]): T {
    return xs[Math.floor(this.next() * xs.length)];
  }

  normal(media = 0, sd = 1): number {
    let u = 0;
    while (u === 0) u = this.next();
    const v = this.next();
    return media + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  lognormal(mediana: number, sdLog: number): number {
    return mediana * Math.exp(this.normal(0, sdLog));
  }

  /** Gamma(k, θ=1) por Marsaglia–Tsang. */
  gamma(k: number): number {
    if (k < 1) return this.gamma(k + 1) * Math.pow(this.next() || 1e-12, 1 / k);
    const d = k - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x: number;
      let v: number;
      do {
        x = this.normal();
        v = 1 + c * x;
      } while (v <= 0);
      v = v * v * v;
      const u = this.next();
      if (u < 1 - 0.0331 * x ** 4) return d * v;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  }

  poisson(mu: number): number {
    if (mu <= 0) return 0;
    if (mu > 30) return Math.max(0, Math.round(this.normal(mu, Math.sqrt(mu))));
    const L = Math.exp(-mu);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= this.next();
    } while (p > L);
    return k - 1;
  }

  /** Binomial Negativa (gamma–Poisson) con media mu y tamaño r. */
  negBin(mu: number, r: number): number {
    if (mu <= 0) return 0;
    return this.poisson((mu * this.gamma(r)) / r);
  }

  binomial(n: number, p: number): number {
    let k = 0;
    for (let i = 0; i < n; i++) if (this.next() < p) k++;
    return k;
  }

  /** Índice muestreado según pesos (no negativos). */
  indicePonderado(pesos: readonly number[]): number {
    let total = 0;
    for (const w of pesos) total += w;
    if (total <= 0) return Math.floor(this.next() * pesos.length);
    let x = this.next() * total;
    for (let i = 0; i < pesos.length; i++) {
      x -= pesos[i];
      if (x < 0) return i;
    }
    return pesos.length - 1;
  }

  /** Muestra `n` elementos sin reemplazo según pesos. */
  muestraPonderada<T>(xs: readonly T[], pesos: readonly number[], n: number): T[] {
    const pool = xs.map((x, i) => ({ x, w: pesos[i] }));
    const res: T[] = [];
    while (res.length < n && pool.length) {
      const i = this.indicePonderado(pool.map((p) => p.w));
      res.push(pool[i].x);
      pool.splice(i, 1);
    }
    return res;
  }

  barajar<T>(xs: T[]): T[] {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [xs[i], xs[j]] = [xs[j], xs[i]];
    }
    return xs;
  }
}
