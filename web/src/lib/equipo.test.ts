import { describe, expect, it } from "vitest";
import { equipoTemporada, ligaMedias, serieEquipo } from "@/test/fabricas";
import {
  FILTROS_EQUIPO_DEFECTO,
  lineaDefectoEquipo,
  parsearFiltrosEquipo,
  resultadoDe,
  resumenSerieEquipo,
  serializarFiltrosEquipo,
  serieEquipo as serieGrafico,
  tablaMedias,
  tipoMercadoGrafico,
} from "./equipo";

describe("filtros de la ficha de equipo (URL)", () => {
  it("por defecto no escribe parámetros", () => {
    expect(serializarFiltrosEquipo(FILTROS_EQUIPO_DEFECTO)).toBe("");
    expect(parsearFiltrosEquipo({})).toEqual(FILTROS_EQUIPO_DEFECTO);
  });
  it("ida y vuelta", () => {
    const f = {
      mercado: "corners_total" as const,
      linea: 10.5,
      lado: "menos" as const,
      ventana: "temporada_anterior" as const,
      condicion: "fuera" as const,
      alcance: "club" as const,
    };
    const qs = serializarFiltrosEquipo(f);
    expect(qs).toContain("comp=club");
    expect(parsearFiltrosEquipo(new URLSearchParams(qs))).toEqual(f);
  });
  it("valores no válidos ⇒ defecto; coma decimal; BTTS fija 0,5", () => {
    expect(parsearFiltrosEquipo({ mercado: "xx", linea: "abc", ventana: "U99", cond: "?" })).toEqual(FILTROS_EQUIPO_DEFECTO);
    expect(parsearFiltrosEquipo({ mercado: "corners", linea: "6,5" }).linea).toBe(6.5);
    expect(parsearFiltrosEquipo({ mercado: "btts", linea: "3.5" }).linea).toBe(0.5);
    expect(parsearFiltrosEquipo({ mercado: "goles", linea: "1000" }).linea).toBe(40.5);
    expect(tipoMercadoGrafico("goles_total")).toBe("partido");
    expect(tipoMercadoGrafico("corners")).toBe("equipo");
    expect(lineaDefectoEquipo("goles")).toBeGreaterThan(0);
  });
});

describe("serie del gráfico de equipo", () => {
  const filas = [
    ...serieEquipo(Array.from({ length: 12 }, (_, i) => ({ corners: i, corners_concedidos: 2, es_local: i % 2 === 0 }))),
    ...serieEquipo([{ temporada: "2025-26", corners: 20 }]).map((f) => ({ ...f, fecha_utc: "2026-03-01T20:00:00.000Z", partido_id: 9999 })),
  ];
  it("U10 cronológica con acierto según la línea", () => {
    const s = serieGrafico(filas, { ...FILTROS_EQUIPO_DEFECTO, mercado: "corners", linea: 5.5 }, "2026-27");
    expect(s.map((p) => p.valor)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(s.filter((p) => p.acierto).length).toBe(6);
    const r = resumenSerieEquipo(s, 5.5, "mas");
    expect(r.hit.aciertos).toBe(6);
    expect(r.media).toBeCloseTo(6.5);
  });
  it("totales de partido desde la fila del equipo, condición y temporada anterior", () => {
    const tot = serieGrafico(
      filas,
      { ...FILTROS_EQUIPO_DEFECTO, mercado: "corners_total", linea: 9.5, ventana: "U5", condicion: "casa" },
      "2026-27",
    );
    expect(tot.every((p) => p.es_local)).toBe(true);
    expect(tot.map((p) => p.valor)).toEqual([4, 6, 8, 10, 12]);
    const ant = serieGrafico(filas, { ...FILTROS_EQUIPO_DEFECTO, mercado: "corners", ventana: "temporada_anterior" }, "2026-27");
    expect(ant.map((p) => p.valor)).toEqual([20]);
  });
});

describe("tablaMedias y resultados", () => {
  it("total/casa/fuera + media de liga", () => {
    const t = tablaMedias(
      [
        equipoTemporada({ condicion: "total", partidos: 16, goles: 1.5 }),
        equipoTemporada({ condicion: "local", partidos: 8, goles: 2 }),
        equipoTemporada({ condicion: "visitante", partidos: 8, goles: 1 }),
      ],
      [ligaMedias({ goles: 1.4, goles_1p: 0.6 })],
    );
    expect(t.partidos).toEqual({ total: 16, local: 8, visitante: 8 });
    const g = t.filas.find((f) => f.clave === "goles")!;
    expect([g.total, g.casa, g.fuera, g.liga]).toEqual([1.5, 2, 1, 1.4]);
    expect(t.filas.find((f) => f.clave === "goles_2p")!.liga).toBeCloseTo(0.8);
    expect(t.filas.find((f) => f.clave === "btts_rate")!.pct).toBe(true);
    expect(tablaMedias([], []).partidos.total).toBe(0);
  });
  it("G/E/P", () => {
    expect(resultadoDe(2, 1)).toBe("G");
    expect(resultadoDe(1, 1)).toBe("E");
    expect(resultadoDe(0, 3)).toBe("P");
    expect(resultadoDe(null, 1)).toBeNull();
  });
});
