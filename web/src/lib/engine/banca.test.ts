import { describe, expect, it } from "vitest";
import {
  BANCA_POR_DEFECTO,
  esBancaValida,
  normalizarBanca,
  restablecerBanca,
  topeDiarioEur,
  topeDiarioU,
  validarBanca,
} from "./banca";

describe("BancaConfig", () => {
  it("valores por defecto del PLAN §5.3", () => {
    const d = restablecerBanca();
    expect(d.bank_eur).toBe(500);
    expect(d.unidad_modo).toBe("auto_pct");
    expect(d.unidad_pct).toBe(2);
    expect(d.tope_diario_u).toBe(5);
    expect(d.tope_diario_pct).toBe(10);
    expect(d.cuota_minima).toBe(1.55);
    expect(d.ev_minimo).toBe(0.05);
    expect(d.discrepancia_max_pt).toBe(10);
    expect([d.tramo_bajo_min, d.tramo_bajo_max]).toEqual([0.48, 0.55]);
    expect(d.tramos).toEqual([
      { ev_min: 0.05, stake_u: 0.25 },
      { ev_min: 0.07, stake_u: 0.5 },
      { ev_min: 0.09, stake_u: 0.75 },
      { ev_min: 0.12, stake_u: 1 },
    ]);
    expect(esBancaValida(d)).toBe(true);
    expect(topeDiarioU(d)).toBe(5);
    expect(topeDiarioEur(d)).toBe(50);
  });

  it("restablecer devuelve una copia independiente", () => {
    const a = restablecerBanca();
    a.tramos[0].stake_u = 9;
    expect(BANCA_POR_DEFECTO.tramos[0].stake_u).toBe(0.25);
    expect(restablecerBanca().tramos[0].stake_u).toBe(0.25);
  });

  it("validación", () => {
    const errores = validarBanca({
      ...restablecerBanca(),
      bank_eur: 0,
      unidad_pct: 20,
      cuota_minima: 1,
      tramo_bajo_min: 0.6,
      tramos: [
        { ev_min: 0.05, stake_u: 0.25 },
        { ev_min: 0.04, stake_u: 0.5 },
      ],
    });
    const campos = errores.map((e) => e.campo);
    expect(campos).toContain("bank_eur");
    expect(campos).toContain("unidad_pct");
    expect(campos).toContain("cuota_minima");
    expect(campos).toContain("tramo_bajo_min");
    expect(campos).toContain("tramos.1");
    expect(validarBanca({ ...restablecerBanca(), unidad_modo: "manual_eur", unidad_eur_manual: 600 }).map((e) => e.campo)).toContain(
      "unidad_eur_manual",
    );
  });

  it("normalizar rellena campos ausentes y ordena tramos", () => {
    const n = normalizarBanca({
      bank_eur: 1000,
      unidad_modo: "raro",
      tramos: [
        { ev_min: 0.1, stake_u: 1 },
        { ev_min: 0.05, stake_u: 0.5 },
        { foo: 1 },
      ],
    });
    expect(n.bank_eur).toBe(1000);
    expect(n.unidad_modo).toBe("auto_pct");
    expect(n.tramos).toEqual([
      { ev_min: 0.05, stake_u: 0.5 },
      { ev_min: 0.1, stake_u: 1 },
    ]);
    expect(n.cuota_minima).toBe(1.55);
    expect(normalizarBanca(null)).toEqual(restablecerBanca());
  });
});
