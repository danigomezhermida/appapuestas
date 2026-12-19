import { describe, expect, it } from "vitest";
import { serieEquipo, serieJugador } from "@/test/fabricas";
import {
  contextoFiltro,
  esAcierto,
  filtrarFilasEquipo,
  filtrarPorAlcance,
  FILTROS_JUGADOR_DEFECTO,
  hayCompeticionesNoLiga,
  filtrarFilasJugador,
  hitRate,
  p90,
  rachaVsRealidad,
  record,
  resumenEquipo,
  resumenJugador,
  tiraJugador,
  type ContextoFiltro,
} from "./ventanas";

const ctx: ContextoFiltro = {
  temporadaActual: "2026-27",
  tipoLiga: (id) => (id === 99 ? "copa" : "liga"),
};

describe("esAcierto / hitRate", () => {
  it("más/menos y push en línea entera", () => {
    expect(esAcierto(2, 1.5, "mas")).toBe(true);
    expect(esAcierto(1, 1.5, "mas")).toBe(false);
    expect(esAcierto(1, 1.5, "menos")).toBe(true);
    expect(esAcierto(2, 2, "mas")).toBeNull();
    expect(esAcierto(null, 0.5, "mas")).toBeNull();
  });
  it("récord 7/10", () => {
    const h = hitRate([1, 2, 0, 3, 1, 1, 0, 2, 1, 0], 0.5, "mas");
    expect(h.aciertos).toBe(7);
    expect(h.total).toBe(10);
    expect(h.tasa).toBeCloseTo(0.7);
    expect(record(h)).toBe("7/10");
  });
});

describe("filtrarFilasJugador", () => {
  const filas = [
    ...serieJugador(
      Array.from({ length: 14 }, (_, i) => ({
        remates: i % 4,
        es_local: i % 2 === 0,
        es_titular: i !== 3,
        minutos: i === 3 ? 12 : i === 5 ? 0 : i === 7 ? 55 : 90,
      })),
    ),
    // copa: excluida por defecto
    ...serieJugador([{ liga_id: 99, remates: 9 }]).map((f) => ({ ...f, fecha_utc: "2026-12-10T20:00:00.000Z" })),
    // temporada anterior
    ...serieJugador([{ temporada: "2025-26", remates: 5 }, { temporada: "2025-26", remates: 4 }]).map((f, i) => ({
      ...f,
      fecha_utc: `2026-0${3 + i}-01T20:00:00.000Z`,
    })),
  ];

  it("U5 = 5 últimas apariciones de la temporada actual, liga, minutos > 0, más reciente primero", () => {
    const r = filtrarFilasJugador(filas, { ventana: "U5", condicion: "todos", titular: "todos", alcance: "liga" }, ctx);
    expect(r).toHaveLength(5);
    expect(r.every((f) => f.temporada === "2026-27" && f.liga_id === 1 && f.minutos > 0)).toBe(true);
    expect(r[0].fecha_utc > r[1].fecha_utc).toBe(true);
  });
  it("Temporada excluye el partido sin minutos", () => {
    const r = filtrarFilasJugador(filas, { ventana: "temporada", condicion: "todos", titular: "todos", alcance: "liga" }, ctx);
    expect(r).toHaveLength(13);
  });
  it("Alcance 'club' incluye copa; 'liga' no", () => {
    const club = filtrarFilasJugador(filas, { ventana: "temporada", condicion: "todos", titular: "todos", alcance: "club" }, ctx);
    expect(club).toHaveLength(14);
  });
  it("Temp. anterior sólo usa la temporada anterior", () => {
    const r = filtrarFilasJugador(filas, { ventana: "temporada_anterior", condicion: "todos", titular: "todos", alcance: "liga" }, ctx);
    expect(r).toHaveLength(2);
    expect(r.every((f) => f.temporada === "2025-26")).toBe(true);
  });
  it("Casa / Fuera", () => {
    const casa = filtrarFilasJugador(filas, { ventana: "temporada", condicion: "casa", titular: "todos", alcance: "liga" }, ctx);
    expect(casa.every((f) => f.es_local)).toBe(true);
    const fuera = filtrarFilasJugador(filas, { ventana: "temporada", condicion: "fuera", titular: "todos", alcance: "liga" }, ctx);
    expect(fuera.every((f) => !f.es_local)).toBe(true);
    expect(casa.length + fuera.length).toBe(13);
  });
  it("Solo titular vs ≥ 60 min", () => {
    const tit = filtrarFilasJugador(filas, { ventana: "temporada", condicion: "todos", titular: "titular", alcance: "liga" }, ctx);
    expect(tit.every((f) => f.es_titular)).toBe(true);
    expect(tit).toHaveLength(12); // 13 − el cameo de 12'
    const m60 = filtrarFilasJugador(filas, { ventana: "temporada", condicion: "todos", titular: "min60", alcance: "liga" }, ctx);
    expect(m60.every((f) => f.minutos >= 60)).toBe(true);
    expect(m60).toHaveLength(11); // sin el cameo ni el de 55'
  });
});

describe("resúmenes", () => {
  it("P90 y promedio", () => {
    const filas = serieJugador([
      { remates: 2, minutos: 90 },
      { remates: 1, minutos: 45 },
      { remates: 3, minutos: 90 },
    ]);
    expect(p90(filas, "remates")).toBeCloseTo((6 / 225) * 90);
    const r = resumenJugador(filas, "remates", 1.5, "mas");
    expect(r.promedio).toBeCloseTo(2);
    expect(r.hit.aciertos).toBe(2);
    expect(r.minutos).toBe(225);
    expect(r.titularidades).toBe(3);
  });
  it("tarjetas = amarillas + rojas", () => {
    const filas = serieJugador([{ amarillas: 1, rojas: 1 }, { amarillas: 0, rojas: 0 }]);
    expect(resumenJugador(filas, "tarjetas", 0.5).total).toBe(2);
  });
  it("resumen de equipo y total de partido desde una fila", () => {
    const filas = serieEquipo([
      { goles: 2, goles_encajados: 1 },
      { goles: 0, goles_encajados: 0 },
      { goles: 1, goles_encajados: 3 },
    ]);
    expect(resumenEquipo(filas, "goles", 0.5).hit.aciertos).toBe(2);
    expect(resumenEquipo(filas, "goles_total", 2.5).hit.aciertos).toBe(2);
    expect(resumenEquipo(filas, "btts", 0.5).hit.aciertos).toBe(2);
  });
  it("filtrarFilasEquipo por condición", () => {
    const filas = serieEquipo([{ es_local: true }, { es_local: false }, { es_local: true }]);
    expect(filtrarFilasEquipo(filas, { ventana: "temporada", condicion: "casa", alcance: "liga" }, ctx)).toHaveLength(2);
  });
});

describe("tira de últimos N", () => {
  it("orden cronológico con L/V, rival, minutos y acierto", () => {
    const filas = serieJugador(
      Array.from({ length: 12 }, (_, i) => ({ remates: i % 3, es_local: i % 2 === 0, rival_id: 100 + i, minutos: 60 + i })),
    );
    const t = tiraJugador(filas, "remates", 0.5, "mas", 10);
    expect(t).toHaveLength(10);
    expect(t[0].rival_id).toBe(102);
    expect(t[9].rival_id).toBe(111);
    expect(t[9].minutos).toBe(71);
    expect(t[9].valor).toBe(2);
    expect(t[9].acierto).toBe(true);
    expect(t[7].valor).toBe(0);
    expect(t[7].acierto).toBe(false);
  });
});

describe("racha vs realidad", () => {
  it("U5 ≥ 25 pt por encima de la temporada", () => {
    // más reciente primero: 5/5 recientes, luego 3/10
    const vals = [1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1];
    const r = rachaVsRealidad(vals, 0.5, "mas");
    expect(r.u5.aciertos).toBe(5);
    expect(r.temporada.aciertos).toBe(8);
    expect(r.rachaInflada).toBe(true);
    expect(r.rachaFloja).toBe(false);
  });
  it("menos de 4/7", () => {
    const r = rachaVsRealidad([0, 1, 0, 1, 0, 1, 0, 1, 1, 1], 0.5, "mas");
    expect(r.u7.aciertos).toBe(3);
    expect(r.rachaFloja).toBe(true);
  });
  it("'< 4/7' salta un partido sin dato y cuenta los push como no acierto", () => {
    const r = rachaVsRealidad([0, 0, 0, null, 0, 0, 0, 1, 1, 1, 1, 1], 0.5, "mas");
    expect(r.aciertosUltimos7).toBe(1); // el 7º con dato es el primer 1
    expect(r.rachaFloja).toBe(true);
    // línea entera 1: tres push (valor 1) y dos aciertos en los últimos 7 ⇒ 2/7
    const push = rachaVsRealidad([1, 1, 1, 0, 0, 2, 2, 2, 2, 2], 1, "mas");
    expect(push.aciertosUltimos7).toBe(2);
    expect(push.rachaFloja).toBe(true);
    expect(rachaVsRealidad([1, 1, 1, 1, null, 0, 0, 0], 0.5, "mas").rachaFloja).toBe(false);
  });
  it("con menos de 7 partidos no evalúa '< 4/7'", () => {
    expect(rachaVsRealidad([0, 0, 0, null, 0, 0, 0], 0.5, "mas").rachaFloja).toBe(false);
    expect(rachaVsRealidad([0, 0, 0], 0.5, "mas").rachaFloja).toBe(false);
  });
});

describe("alcance de competición (PLAN §1.1)", () => {
  const tipos = { 1: "liga", 2: "copa", 3: "europa", 4: "seleccion" } as const;
  const filas = serieJugador([{ liga_id: 1 }, { liga_id: 2 }, { liga_id: 3 }, { liga_id: 4 }, { liga_id: 1 }]);
  it("Solo liga por defecto; club = liga+copa+europa; todo = todo", () => {
    expect(filtrarPorAlcance(filas, "liga", tipos).map((f) => f.liga_id)).toEqual([1, 1]);
    expect(filtrarPorAlcance(filas, "club", tipos).map((f) => f.liga_id)).toEqual([1, 2, 3, 1]);
    expect(filtrarPorAlcance(filas, "todo", tipos)).toHaveLength(5);
    expect(FILTROS_JUGADOR_DEFECTO.alcance).toBe("liga");
  });
  it("filtrarFilasJugador respeta el mapa de tipos del contexto", () => {
    const sel = filtrarFilasJugador(filas, { ...FILTROS_JUGADOR_DEFECTO, ventana: "temporada" }, contextoFiltro("2026-27", tipos));
    expect(sel.map((f) => f.liga_id)).toEqual([1, 1]);
  });
  it("hayCompeticionesNoLiga", () => {
    expect(hayCompeticionesNoLiga(filas, tipos)).toBe(true);
    expect(hayCompeticionesNoLiga(filas.filter((f) => f.liga_id === 1), tipos)).toBe(false);
    expect(hayCompeticionesNoLiga(filas, null)).toBe(false);
  });
});
