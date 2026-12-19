import { describe, expect, it } from "vitest";
import {
  etiquetaDia,
  formatCuota,
  formatEur,
  formatEV,
  formatFechaCorta,
  formatHora,
  formatLinea,
  formatLineaCorta,
  formatNumero,
  formatPct,
  formatPuntos,
  formatRecord,
  formatU,
  parseCuota,
  parseDecimal,
  parseImporte,
} from "./format";

const nb = (s: string) => s.replace(/\u00a0|\u202f/g, " ");

describe("format es-ES", () => {
  it("números, %, cuotas, EV, €, u", () => {
    expect(formatNumero(2.456, 2)).toBe("2,46");
    expect(formatPct(0.55)).toBe("55,0 %");
    expect(formatPct(0.5512, 1)).toBe("55,1 %");
    expect(formatPuntos(0.123)).toBe("12,3 pt");
    expect(formatCuota(1.96)).toBe("1,96");
    expect(formatCuota(2)).toBe("2,00");
    expect(formatEV(0.078)).toBe("+7,8 %");
    expect(formatEV(-0.031)).toBe("−3,1 %");
    expect(formatEV(0)).toBe("0,0 %");
    expect(nb(formatEur(10))).toBe("10,00 €");
    expect(formatU(0.25)).toBe("0,25u");
    expect(formatU(1)).toBe("1u");
    expect(formatRecord(7, 10)).toBe("7/10");
    expect(formatNumero(null)).toBe("—");
    expect(formatNumero(Number.NaN)).toBe("—");
  });

  it("líneas", () => {
    expect(formatLinea(0.5, "mas")).toBe("Más de 0,5");
    expect(formatLinea(2.5, "menos")).toBe("Menos de 2,5");
    expect(formatLineaCorta(0.5)).toBe("1+");
    expect(formatLineaCorta(2.5)).toBe("3+");
  });

  it("parseCuota acepta coma o punto", () => {
    expect(parseCuota("1,96")).toBe(1.96);
    expect(parseCuota(" 2.10 ")).toBe(2.1);
    expect(parseCuota("1")).toBeNull();
    expect(parseCuota("abc")).toBeNull();
    expect(parseCuota("")).toBeNull();
    expect(parseDecimal("-3,5")).toBe(-3.5);
    // tope: '196' (coma olvidada) se acepta, pero no cuotas absurdas
    expect(parseCuota("1000")).toBe(1000);
    expect(parseCuota("1001")).toBeNull();
  });

  it("parseImporte lee el punto de miles es-ES", () => {
    expect(parseImporte("1.500")).toBe(1500);
    expect(parseImporte("12.000,50")).toBe(12000.5);
    expect(parseImporte("1.000.000")).toBe(1_000_000);
    expect(parseImporte("1,5")).toBe(1.5);
    expect(parseImporte("1.5")).toBe(1.5);
    expect(parseImporte("0.500")).toBe(0.5);
    expect(parseImporte("10.25")).toBe(10.25);
    expect(parseImporte("1.50.0")).toBeNull();
    expect(parseImporte("")).toBeNull();
  });

  it("fechas en Europe/Madrid", () => {
    // 20:00 UTC en diciembre = 21:00 en Madrid (UTC+1)
    expect(formatHora("2026-12-19T20:00:00Z")).toBe("21:00");
    // 19:00 UTC en agosto = 21:00 en Madrid (UTC+2)
    expect(formatHora("2026-08-15T19:00:00Z")).toBe("21:00");
    // 23:30 UTC del 19 = 00:30 del 20 en Madrid
    expect(formatFechaCorta("2026-12-19T23:30:00Z")).toMatch(/20/);
    expect(etiquetaDia("2026-12-19", "2026-12-19T10:00:00Z")).toBe("Hoy");
    expect(etiquetaDia("2026-12-20", "2026-12-19T10:00:00Z")).toBe("Mañana");
    expect(etiquetaDia("2026-12-18", "2026-12-19T10:00:00Z")).toBe("Ayer");
  });
});

import { abreviaturaEquipo, iniciales } from "./format";

describe("nombres compactos", () => {
  it("abreviatura de equipo y iniciales", () => {
    expect(abreviaturaEquipo({ nombre: "AD Campodelta", nombre_corto: "Campodelta" })).toBe("CAM");
    expect(abreviaturaEquipo({ nombre: "1. FC Peñaserra", nombre_corto: null })).toBe("1FC");
    expect(abreviaturaEquipo({ nombre: "Peñaserra", nombre_corto: "Peñaserra" })).toBe("PEÑ");
    expect(abreviaturaEquipo(null)).toBe("—");
    expect(iniciales("Jack Van der Brink")).toBe("JB");
    expect(iniciales("Pelé")).toBe("PE");
  });
});
