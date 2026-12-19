import { describe, expect, it } from "vitest";
import { metricasArbitro, perfilArbitro, textoDelta } from "./arbitro";
import type { VArbitroTemporada } from "./types";

const arb = (p: Partial<VArbitroTemporada> = {}): VArbitroTemporada => ({
  arbitro_id: 5,
  temporada: "2026-27",
  partidos: 10,
  faltas_pp: 22,
  amarillas_pp: 4.4,
  rojas_pp: 0.2,
  tarjetas_pp: 4.6,
  penaltis: 3,
  penaltis_pp: 0.3,
  ...p,
});
const liga = {
  liga_id: 1,
  temporada: "2026-27",
  partidos: 150,
  faltas_pp: 22,
  amarillas_pp: 4,
  rojas_pp: 0.1,
  tarjetas_pp: 4,
  penaltis_pp: 0.3,
};

describe("metricasArbitro", () => {
  it("diferencias relativas frente a la liga", () => {
    const m = metricasArbitro(arb(), liga);
    expect(m.map((x) => x.clave)).toEqual(["faltas", "amarillas", "rojas", "tarjetas", "penaltis"]);
    expect(m[0].delta).toBeCloseTo(0);
    expect(m[3].delta).toBeCloseTo(0.15);
    expect(m[2].delta).toBeCloseTo(1);
  });
  it("sin referencia de liga ⇒ delta null", () => {
    const m = metricasArbitro(arb(), null);
    expect(m.every((x) => x.delta === null && x.liga === null)).toBe(true);
    expect(metricasArbitro(null, liga)[0].valor).toBeNull();
  });
  it("texto y perfil", () => {
    expect(textoDelta(0.15)).toBe("+15 % vs liga");
    expect(textoDelta(-0.08)).toBe("−8 % vs liga");
    expect(textoDelta(0.01)).toBe("≈ media de la liga");
    expect(textoDelta(null)).toBe("sin referencia");
    expect(perfilArbitro(metricasArbitro(arb(), liga))?.etiqueta).toBe("Más tarjetas que la media");
    expect(perfilArbitro(metricasArbitro(arb({ tarjetas_pp: 3.2 }), liga))?.tono).toBe("info");
    expect(perfilArbitro(metricasArbitro(arb({ tarjetas_pp: 4.1 }), liga))?.tono).toBe("neutro");
    expect(perfilArbitro(metricasArbitro(arb(), null))).toBeNull();
  });
});
