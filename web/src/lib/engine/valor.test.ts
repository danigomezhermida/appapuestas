import { describe, expect, it } from "vitest";
import { BANCA_POR_DEFECTO, restablecerBanca, topeDiarioU, valorUnidadEur, type BancaConfig } from "./banca";
import { calcularEV, calcularValor, cuotaJusta, cuotaMinimaValor, probabilidadPush, tramoParaEV } from "./valor";
import { elegirDistribucion, probMas, probMenos, probPush } from "./distribuciones";
import { rachaVsRealidad } from "./ventanas";

const cfg = (): BancaConfig => restablecerBanca();

describe("calculadora de valor (PLAN §5.2)", () => {
  it("ejemplo del spec: p = 0,55 y cuota 1,96 ⇒ EV = +7,8 % ⇒ 0,5u = 5 €", () => {
    expect(calcularEV(0.55, 1.96)).toBeCloseTo(0.078, 10);
    const r = calcularValor({ p: 0.55, cuota: 1.96, config: cfg() });
    expect(r.ev).toBeCloseTo(0.078, 10);
    expect(r.cuota_justa).toBeCloseTo(1 / 0.55, 10);
    expect(r.cuota_minima_valor).toBeCloseTo(1.05 / 0.55, 10);
    expect(r.implicita).toBeCloseTo(1 / 1.96, 10);
    expect(r.discrepancia).toBeCloseTo(Math.abs(1 / 1.96 - 0.55), 10);
    expect(r.pasa_filtros).toBe(true);
    expect(r.unidad_eur).toBe(10);
    expect(r.stake?.u).toBe(0.5);
    expect(r.stake?.eur).toBe(5);
    // 55 % está en el tramo de baja confianza (48–55 %)
    expect(r.alertas.map((a) => a.tipo)).toContain("tramo_bajo");
  });

  it("sin cuota: sólo p, cuota justa y cuota mínima con valor", () => {
    const r = calcularValor({ p: 0.7, config: cfg() });
    expect(r.cuota_justa).toBeCloseTo(1 / 0.7, 10);
    // max(1,55, 1,05/0,7 = 1,5) = 1,55
    expect(r.cuota_minima_valor).toBeCloseTo(1.55, 10);
    expect(r.ev).toBeNull();
    expect(r.stake).toBeNull();
    expect(r.pasa_filtros).toBeNull();
  });

  it("cuota mínima con valor = max(cuota mínima, (1+EV mín)/p)", () => {
    expect(cuotaMinimaValor(0.5, { cuota_minima: 1.55, ev_minimo: 0.05 })).toBeCloseTo(2.1, 10);
    expect(cuotaMinimaValor(0.8, { cuota_minima: 1.55, ev_minimo: 0.05 })).toBeCloseTo(1.55, 10);
    expect(cuotaJusta(0)).toBeNull();
  });

  it("tramos de stake por EV", () => {
    const t = BANCA_POR_DEFECTO.tramos;
    expect(tramoParaEV(0.049, t)).toBeNull();
    expect(tramoParaEV(0.05, t)?.stake_u).toBe(0.25);
    expect(tramoParaEV(0.0699, t)?.stake_u).toBe(0.25);
    expect(tramoParaEV(0.07, t)?.stake_u).toBe(0.5);
    expect(tramoParaEV(0.1, t)?.stake_u).toBe(0.75);
    expect(tramoParaEV(0.12, t)?.stake_u).toBe(1);
    expect(tramoParaEV(0.5, t)?.stake_u).toBe(1);
  });

  it("EV exacto en la frontera del tramo (redondeo binario)", () => {
    // 0,6 · 1,7833… ≈ 0,07 con error de coma flotante
    const r = calcularValor({ p: 0.5, cuota: 2.14, config: cfg() });
    expect(r.ev).toBeCloseTo(0.07, 10);
    expect(r.stake?.u).toBe(0.5);
  });

  it("filtros duros: cuota bajo mínimo y EV bajo mínimo ⇒ stake 0", () => {
    const r1 = calcularValor({ p: 0.8, cuota: 1.5, config: cfg() });
    expect(r1.ev).toBeCloseTo(0.2, 10);
    expect(r1.alertas.map((a) => a.tipo)).toContain("cuota_bajo_minimo");
    expect(r1.pasa_filtros).toBe(false);
    expect(r1.stake?.u).toBe(0);
    const r2 = calcularValor({ p: 0.5, cuota: 2.05, config: cfg() });
    expect(r2.alertas.map((a) => a.tipo)).toContain("ev_bajo_minimo");
    expect(r2.stake?.u).toBe(0);
  });

  it("aviso de discrepancia > 10 pt", () => {
    const r = calcularValor({ p: 0.7, cuota: 2.5, config: cfg() });
    expect(r.discrepancia).toBeCloseTo(0.3, 10);
    expect(r.alertas.map((a) => a.tipo)).toContain("discrepancia");
    expect(r.stake?.u).toBe(1);
  });

  it("tope por mercado (faltas_recibidas ≤ 0,5u)", () => {
    const r = calcularValor({ p: 0.7, cuota: 1.8, mercado: "faltas_recibidas", config: cfg() });
    expect(r.ev).toBeCloseTo(0.26, 10);
    expect(r.stake?.u_tramo).toBe(1);
    expect(r.stake?.u).toBe(0.5);
    expect(r.stake?.limitado_por).toEqual(["mercado"]);
  });

  it("tope diario considerando lo apostado hoy", () => {
    const r = calcularValor({ p: 0.7, cuota: 1.8, config: cfg(), stakeHoyU: 4.8 });
    expect(r.stake?.u).toBe(0.2);
    expect(r.stake?.eur).toBe(2);
    expect(r.stake?.limitado_por).toEqual(["diario"]);
    const lleno = calcularValor({ p: 0.7, cuota: 1.8, config: cfg(), stakeHoyU: 5 });
    expect(lleno.stake?.u).toBe(0);
    expect(lleno.alertas.find((a) => a.tipo === "tope_diario")?.nivel).toBe("bloqueo");
  });

  it("tope diario en % del bank", () => {
    const c = { ...cfg(), tope_diario_modo: "pct_bank" as const, tope_diario_pct: 10 };
    expect(topeDiarioU(c)).toBe(5);
    const r = calcularValor({ p: 0.7, cuota: 1.8, config: c, stakeHoyU: 4.5 });
    expect(r.stake?.u).toBe(0.5);
  });

  it("alertas de racha vs realidad", () => {
    const racha = rachaVsRealidad([1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 0.5, "mas");
    const r = calcularValor({ p: 0.62, config: cfg(), racha });
    expect(r.alertas.map((a) => a.tipo)).toContain("racha_inflada");
    const floja = rachaVsRealidad([0, 0, 1, 0, 1, 0, 1, 1, 1, 1], 0.5, "mas");
    const r2 = calcularValor({ p: 0.62, config: cfg(), racha: floja });
    expect(r2.alertas.map((a) => a.tipo)).toContain("racha_floja");
  });
});

describe("unidad", () => {
  it("500 € al 2 % ⇒ 1u = 10 €; manual", () => {
    expect(valorUnidadEur(cfg())).toBe(10);
    expect(valorUnidadEur({ ...cfg(), unidad_pct: 1 })).toBe(5);
    expect(valorUnidadEur({ ...cfg(), unidad_pct: 3 })).toBe(15);
    expect(valorUnidadEur({ ...cfg(), unidad_modo: "manual_eur", unidad_eur_manual: 12.5 })).toBe(12.5);
  });
});

describe("líneas enteras: push (CONTRACTS §5)", () => {
  it("x,5 ⇒ sin push y fórmulas idénticas al PLAN", () => {
    expect(probabilidadPush(1.5, 0.6, 0.4)).toBe(0);
    const a = calcularValor({ p: 0.6, cuota: 1.9, config: cfg() });
    const b = calcularValor({ p: 0.6, pPush: 0, cuota: 1.9, config: cfg() });
    expect(b).toEqual(a);
    expect(a.p_push).toBe(0);
  });
  it("línea entera: el push devuelve el stake ⇒ EV = p·cuota + q − 1", () => {
    const d = elegirDistribucion(2, 1);
    const pMas = probMas(d, 2);
    const pMenos = probMenos(d, 2);
    const q = probabilidadPush(2, pMas, pMenos);
    expect(q).toBeCloseTo(probPush(d, 2), 12);
    expect(pMas + pMenos + q).toBeCloseTo(1, 12);
    const cuota = 2.6;
    const r = calcularValor({ p: pMas, pPush: q, cuota, config: cfg() });
    expect(r.ev).toBeCloseTo(pMas * cuota + q - 1, 12);
    expect(calcularEV(pMas, cuota, q)).toBeCloseTo(pMas * cuota + q - 1, 12);
    // Cuota justa: EV = 0 ⇒ (1 − q)/p
    expect(r.cuota_justa).toBeCloseTo((1 - q) / pMas, 12);
    expect(calcularEV(pMas, r.cuota_justa!, q)).toBeCloseTo(0, 12);
    // Cuota mínima: EV = EV mínimo exacto (si supera la cuota mínima de la banca)
    const cm = cuotaMinimaValor(pMas, cfg(), q)!;
    expect(cm).toBeCloseTo(Math.max(1.55, (1.05 - q) / pMas), 12);
    expect(calcularEV(pMas, cm, q)).toBeGreaterThanOrEqual(0.05 - 1e-12);
    // La casa se compara con p condicionada a que no haya push
    expect(r.discrepancia).toBeCloseTo(Math.abs(1 / cuota - pMas / (1 - q)), 12);
    // Ignorar el push infravaloraría la apuesta
    expect(r.ev!).toBeGreaterThan(calcularEV(pMas, cuota));
    expect(cuotaJusta(pMas, q)!).toBeLessThan(cuotaJusta(pMas)!);
  });
});
