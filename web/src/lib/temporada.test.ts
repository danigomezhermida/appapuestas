import { describe, expect, it } from "vitest";
import {
  esTemporadaValida,
  etiquetaTemporada,
  normalizarTemporada,
  temporadaActual,
  temporadaAnterior,
  temporadaPorFecha,
  temporadaSiguiente,
} from "./temporada";
import { desfaseMadridMs, diferenciaDias, esFechaCivil, fechaMadrid, madridAUtc, rangoDiaMadrid, sumarDias } from "./fechas";

describe("temporada (CONTRACTS §2)", () => {
  it("por fecha: mes ≥ 7 ⇒ Y-(Y+1); si no (Y-1)-Y", () => {
    expect(temporadaPorFecha("2026-12-19T12:00:00Z")).toBe("2026-27");
    expect(temporadaPorFecha("2026-07-01T12:00:00Z")).toBe("2026-27");
    expect(temporadaPorFecha("2026-06-30T12:00:00Z")).toBe("2025-26");
    expect(temporadaPorFecha("2027-01-05T12:00:00Z")).toBe("2026-27");
    expect(temporadaPorFecha("2099-08-01T12:00:00Z")).toBe("2099-00");
  });
  it("anterior / siguiente / validación", () => {
    expect(temporadaAnterior("2026-27")).toBe("2025-26");
    expect(temporadaSiguiente("2026-27")).toBe("2027-28");
    expect(temporadaAnterior("2000-01")).toBe("1999-00");
    expect(esTemporadaValida("2026-27")).toBe(true);
    expect(esTemporadaValida("2026-28")).toBe(false);
    expect(esTemporadaValida("2026/27")).toBe(false);
  });
  it("actual = máxima presente o por fecha", () => {
    expect(temporadaActual(["2025-26", "2026-27", null], "2026-12-19T00:00:00Z")).toBe("2026-27");
    expect(temporadaActual(["2025-26"], "2026-12-19T00:00:00Z")).toBe("2025-26");
    expect(temporadaActual([], "2026-12-19T00:00:00Z")).toBe("2026-27");
  });
  it("normaliza el formato de FotMob", () => {
    expect(normalizarTemporada("2026/2027")).toBe("2026-27");
    expect(normalizarTemporada("2026/27")).toBe("2026-27");
    expect(() => normalizarTemporada("2026/2028")).toThrow();
    expect(etiquetaTemporada("2026-27")).toBe("2026/27");
  });
});

describe("fechas Madrid", () => {
  it("fecha civil y desfase", () => {
    expect(fechaMadrid("2026-12-19T23:30:00Z")).toBe("2026-12-20");
    expect(desfaseMadridMs("2026-12-19T12:00:00Z")).toBe(3_600_000);
    expect(desfaseMadridMs("2026-08-19T12:00:00Z")).toBe(7_200_000);
  });
  it("madridAUtc respeta el horario de verano", () => {
    expect(madridAUtc(2026, 12, 19, 21, 0).toISOString()).toBe("2026-12-19T20:00:00.000Z");
    expect(madridAUtc(2026, 8, 15, 21, 0).toISOString()).toBe("2026-08-15T19:00:00.000Z");
    // día del cambio (29-03-2026, 02:00 → 03:00)
    expect(madridAUtc(2026, 3, 29, 12, 0).toISOString()).toBe("2026-03-29T10:00:00.000Z");
  });
  it("rango de un día civil", () => {
    expect(rangoDiaMadrid("2026-12-19")).toEqual({
      desde: "2026-12-18T23:00:00.000Z",
      hasta: "2026-12-19T23:00:00.000Z",
    });
  });
  it("aritmética de días", () => {
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(diferenciaDias("2026-12-19", "2026-12-26")).toBe(7);
    expect(esFechaCivil("2026-02-30")).toBe(false);
    expect(esFechaCivil("2026-02-28")).toBe(true);
  });
});
