import { describe, expect, it } from "vitest";
import {
  elegirDistribucion,
  estimarDispersion,
  nbCdf,
  nbPmf,
  poissonCdf,
  poissonPmf,
  probMas,
  probMenos,
  probPush,
} from "./distribuciones";

describe("Poisson", () => {
  it("pmf y cdf contra valores conocidos", () => {
    // P(X=0 | 1) = e^-1
    expect(poissonPmf(0, 1)).toBeCloseTo(0.36787944, 8);
    // P(X=2 | 2.5) = e^-2.5 · 2.5²/2
    expect(poissonPmf(2, 2.5)).toBeCloseTo(0.25651562, 7);
    // P(X≤2 | 2.5) = e^-2.5 (1 + 2.5 + 3.125) = 0.5438131
    expect(poissonCdf(2, 2.5)).toBeCloseTo(0.54381311, 7);
    // P(X≤4 | 3) = 0.8152632
    expect(poissonCdf(4, 3)).toBeCloseTo(0.81526324, 7);
    // P(X≤10 | 10) = 0.5830398
    expect(poissonCdf(10, 10)).toBeCloseTo(0.58303975, 6);
  });

  it("probabilidades de línea x.5 suman 1 y no hay push", () => {
    const d = elegirDistribucion(2.5, 1);
    expect(d.tipo).toBe("poisson");
    expect(probMas(d, 2.5)).toBeCloseTo(0.45618689, 7);
    expect(probMenos(d, 2.5)).toBeCloseTo(0.54381311, 7);
    expect(probMas(d, 2.5) + probMenos(d, 2.5)).toBeCloseTo(1, 12);
    expect(probPush(d, 2.5)).toBe(0);
    // P(X ≥ 1 | 1) = 1 − e^-1
    expect(probMas(elegirDistribucion(1, 1), 0.5)).toBeCloseTo(0.63212056, 8);
  });

  it("línea entera: más + menos + push = 1", () => {
    const d = elegirDistribucion(2, 1);
    expect(probMas(d, 2) + probMenos(d, 2) + probPush(d, 2)).toBeCloseTo(1, 12);
    expect(probPush(d, 2)).toBeCloseTo(0.27067057, 7);
  });

  it("μ = 0", () => {
    expect(poissonCdf(0, 0)).toBe(1);
    expect(probMas(elegirDistribucion(0, 2), 0.5)).toBe(0);
  });
});

describe("Binomial Negativa", () => {
  it("valores exactos (μ=2, r=2)", () => {
    // p0 = (r/(r+μ))^r = 0.25; p1 = 0.25; p2 = 0.1875
    expect(nbPmf(0, 2, 2)).toBeCloseTo(0.25, 12);
    expect(nbPmf(1, 2, 2)).toBeCloseTo(0.25, 12);
    expect(nbPmf(2, 2, 2)).toBeCloseTo(0.1875, 12);
    expect(nbCdf(2, 2, 2)).toBeCloseTo(0.6875, 12);
  });

  it("valores exactos (μ=3, φ=2 ⇒ r=3)", () => {
    const d = elegirDistribucion(3, 2);
    expect(d.tipo).toBe("binomial_negativa");
    expect(d.r).toBeCloseTo(3, 12);
    expect(nbCdf(2, 3, 3)).toBeCloseTo(0.5, 12);
    expect(probMas(d, 2.5)).toBeCloseTo(0.5, 12);
  });

  it("media y varianza = φ·μ", () => {
    const mu = 2.4;
    const r = 4;
    let m = 0;
    let m2 = 0;
    for (let k = 0; k < 200; k++) {
      const p = nbPmf(k, mu, r);
      m += k * p;
      m2 += k * k * p;
    }
    expect(m).toBeCloseTo(mu, 8);
    expect(m2 - m * m).toBeCloseTo(mu + (mu * mu) / r, 6);
  });

  it("cola más gruesa que Poisson con la misma media", () => {
    const pois = elegirDistribucion(2, 1);
    const nb = elegirDistribucion(2, 2);
    expect(probMas(nb, 4.5)).toBeGreaterThan(probMas(pois, 4.5));
  });
});

describe("elegirDistribucion", () => {
  it("umbral φ ≤ 1,15 ⇒ Poisson y tope φ ≤ 3", () => {
    expect(elegirDistribucion(2, 1.15).tipo).toBe("poisson");
    expect(elegirDistribucion(2, 1.16).tipo).toBe("binomial_negativa");
    const d = elegirDistribucion(2, 10);
    expect(d.phi).toBe(3);
    expect(d.r).toBeCloseTo(1, 12);
    expect(elegirDistribucion(2, 0.4).phi).toBe(1);
  });
});

describe("estimarDispersion", () => {
  it("conteos constantes ⇒ φ < 1 (infradispersión)", () => {
    expect(estimarDispersion([2, 2, 2, 2, 2, 2])).toBeCloseTo(0, 12);
  });
  it("conteos muy dispersos ⇒ φ > 1,15", () => {
    expect(estimarDispersion([0, 0, 6, 0, 1, 7, 0, 0, 5, 1])).toBeGreaterThan(2);
  });
  it("valor exacto de Pearson", () => {
    // media 2; Σ(x−2)²/2 = (4+0+4+0)/2 = 4; /(n−1=3) = 1.3333
    expect(estimarDispersion([0, 2, 4, 2])).toBeCloseTo(4 / 3, 12);
  });
  it("escala por exposición (minutos/90)", () => {
    // tasa = 6/3 = 2 por 90; esperados [2, 1, 1, 2]... conteos exactamente proporcionales ⇒ φ=0
    expect(estimarDispersion([2, 1, 1, 2], [1, 0.5, 0.5, 1])).toBeCloseTo(0, 12);
  });
  it("menos de 4 observaciones ⇒ 1", () => {
    expect(estimarDispersion([0, 5, 9])).toBe(1);
  });
  it("exposición mínima: un cameo de 1′ con un evento no dispara φ", () => {
    const xs = [2, 2, 1, 3, 2, 2, 1, 3, 2, 2];
    const ex = xs.map(() => 1);
    const sinCameo = estimarDispersion(xs, ex, 30 / 90);
    // sin filtro, e ≈ 0,02 ⇒ (1−0,02)²/0,02 ≈ 45 en χ² ⇒ φ enorme
    expect(estimarDispersion([...xs, 1], [...ex, 1 / 90])).toBeGreaterThan(3);
    expect(estimarDispersion([...xs, 1], [...ex, 1 / 90], 30 / 90)).toBeCloseTo(sinCameo, 12);
    expect(sinCameo).toBeLessThan(1.15);
  });
});
