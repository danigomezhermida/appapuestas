import { describe, expect, it } from "vitest";
import { serieJugador } from "@/test/fabricas";
import {
  FILTROS_FICHA_DEFECTO,
  escalaY,
  parsearFiltrosFicha,
  rachaFicha,
  resumenSerie,
  serializarFiltrosFicha,
  serieGrafico,
} from "./ficha";

const actual = serieJugador(
  Array.from({ length: 14 }, (_, i) => ({
    remates: i >= 9 ? 4 : 1,
    es_local: i % 2 === 0,
    es_titular: i !== 13,
    minutos: i === 13 ? 20 : 90,
  })),
  { jugador_id: 1 },
);
const anterior = serieJugador(
  Array.from({ length: 6 }, () => ({ remates: 3 })),
  { jugador_id: 1, temporada: "2025-26" },
);

describe("filtros de la ficha", () => {
  it("defecto ⇒ query vacía; ida y vuelta", () => {
    expect(serializarFiltrosFicha(FILTROS_FICHA_DEFECTO)).toBe("");
    const f = {
      mercado: "faltas_cometidas" as const,
      linea: 1.5,
      lado: "menos" as const,
      ventana: "temporada_anterior" as const,
      condicion: "fuera" as const,
      soloTitular: true,
      alcance: "todo" as const,
    };
    expect(parsearFiltrosFicha(new URLSearchParams(serializarFiltrosFicha(f)))).toEqual(f);
    expect(parsearFiltrosFicha({ comp: "otra" }).alcance).toBe("liga");
    expect(parsearFiltrosFicha({ mercado: "x", ventana: "U99", linea: "abc" })).toEqual(FILTROS_FICHA_DEFECTO);
  });
});

describe("serie del gráfico", () => {
  it("U5 en orden cronológico con aciertos y titularidad", () => {
    const s = serieGrafico(actual, anterior, { ...FILTROS_FICHA_DEFECTO, ventana: "U5" }, "2026-27");
    expect(s).toHaveLength(5);
    expect(s[0].fecha_utc < s[4].fecha_utc).toBe(true);
    expect(s.every((p) => p.acierto === true)).toBe(true);
    expect(s[4].es_titular).toBe(false);
    const r = resumenSerie(s, 1.5, "mas");
    expect(r.hit.aciertos).toBe(5);
    expect(r.titularidades).toBe(4);
    expect(r.maximo).toBe(4);
  });
  it("temporada anterior sólo con filas de la anterior; solo titular y casa", () => {
    expect(serieGrafico(actual, anterior, { ...FILTROS_FICHA_DEFECTO, ventana: "temporada_anterior" }, "2026-27")).toHaveLength(6);
    const s = serieGrafico(
      actual,
      anterior,
      { ...FILTROS_FICHA_DEFECTO, ventana: "temporada", soloTitular: true, condicion: "casa" },
      "2026-27",
    );
    expect(s.every((p) => p.es_titular && p.es_local)).toBe(true);
    expect(s).toHaveLength(7);
  });
  it("lado menos invierte el acierto; línea entera con igualdad ⇒ push", () => {
    const s = serieGrafico(actual, anterior, { ...FILTROS_FICHA_DEFECTO, ventana: "temporada", lado: "menos", linea: 1 }, "2026-27");
    expect(s.filter((p) => p.acierto === null)).toHaveLength(9);
    expect(s.filter((p) => p.acierto === false)).toHaveLength(5);
  });
});

describe("Racha vs Realidad", () => {
  it("U5/U10/Temporada con P90 y aviso de racha inflada", () => {
    const r = rachaFicha(actual, { mercado: "remates", linea: 1.5, lado: "mas", condicion: "todos", soloTitular: false }, "2026-27");
    expect(r.tramos.map((t) => t.etiqueta)).toEqual(["U5", "U10", "Temporada"]);
    expect(r.tramos[0].hit.tasa).toBe(1);
    expect(r.tramos[2].hit.aciertos).toBe(5);
    expect(r.tramos[2].partidos).toBe(14);
    expect(r.racha.rachaInflada).toBe(true);
    expect(r.divergencias.some((d) => d.nivel === "aviso" && d.mensaje.includes("muy por encima"))).toBe(true);
    expect(r.divergencias.some((d) => d.mensaje.includes("P90 U5"))).toBe(true);
  });
  it("sin divergencia con una serie estable", () => {
    const estable = serieJugador(Array.from({ length: 12 }, (_, i) => ({ remates: i % 2 ? 2 : 1 })));
    const r = rachaFicha(estable, { mercado: "remates", linea: 1.5, lado: "mas", condicion: "todos", soloTitular: false }, "2026-27");
    expect(r.divergencias).toHaveLength(0);
  });
});

describe("escalaY", () => {
  it("usa pasos redondos (1, 2, 5, 10…) y como mucho 6 intervalos", () => {
    expect(escalaY(2)).toEqual({ techo: 2, ticks: [0, 1, 2] });
    expect(escalaY(5)).toEqual({ techo: 5, ticks: [0, 1, 2, 3, 4, 5] });
    expect(escalaY(11)).toEqual({ techo: 12, ticks: [0, 2, 4, 6, 8, 10, 12] });
    expect(escalaY(13)).toEqual({ techo: 15, ticks: [0, 5, 10, 15] });
    expect(escalaY(37)).toEqual({ techo: 40, ticks: [0, 10, 20, 30, 40] });
  });
});

describe("alcance de competición en la ficha (PLAN §1.1)", () => {
  const liga = serieJugador(Array.from({ length: 6 }, () => ({ remates: 2 })));
  const copa = serieJugador(Array.from({ length: 3 }, () => ({ remates: 0, liga_id: 77 }))).map((f, i) => ({
    ...f,
    partido_id: 7000 + i,
    fecha_utc: `2026-12-1${i}T20:00:00.000Z`,
  }));
  const tipos = { 1: "liga", 77: "copa" } as const;
  it("Solo liga por defecto: la copa no entra en el gráfico ni en Racha vs Realidad", () => {
    const f = { ...FILTROS_FICHA_DEFECTO, ventana: "temporada" as const };
    expect(serieGrafico([...liga, ...copa], [], f, "2026-27", tipos)).toHaveLength(6);
    const r = rachaFicha([...liga, ...copa], f, "2026-27", tipos);
    expect(r.racha.temporada.total).toBe(6);
    expect(r.racha.u5.tasa).toBe(1);
  });
  it("«Todas de club» incluye la copa (explícito)", () => {
    const f = { ...FILTROS_FICHA_DEFECTO, ventana: "temporada" as const, alcance: "club" as const };
    expect(serieGrafico([...liga, ...copa], [], f, "2026-27", tipos)).toHaveLength(9);
    expect(rachaFicha([...liga, ...copa], f, "2026-27", tipos).racha.u5.aciertos).toBe(2);
  });
});
