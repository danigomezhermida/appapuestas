import { describe, expect, it } from "vitest";
import { serieEquipo, serieJugador } from "@/test/fabricas";
import { sumarDias } from "./fechas";
import type { Jugador } from "./types";
import {
  calcularTendenciasEquipos,
  calcularTendenciasJugadores,
  cambiarFiltros,
  diasDelRango,
  filtrosPorDefecto,
  parsearFiltrosTendencias,
  pasoLinea,
  POR_PAGINA,
  serializarFiltrosTendencias,
  titularidadDeOnce,
  type ProximoEquipo,
} from "./tendencias";

const jugador = (id: number, equipo_id = 10): Jugador => ({
  id,
  fuente_id: `x:${id}`,
  nombre: `Jugador ${id}`,
  equipo_id,
  posicion: "DEL",
  dorsal: 9,
  foto_url: null,
  activo: true,
  actualizado_en: "2026-12-01T00:00:00Z",
});

const prox = (equipo_id: number, es_local: boolean): ProximoEquipo => ({
  partido_id: 99,
  fecha_utc: "2026-12-20T20:00:00Z",
  liga_id: 1,
  equipo_id,
  rival_id: equipo_id === 10 ? 20 : 10,
  es_local,
  tipo_once: "previsto",
});

describe("filtros de Tendencias en la URL", () => {
  it("defecto ⇒ query vacía; ida y vuelta conserva los valores", () => {
    expect(serializarFiltrosTendencias(filtrosPorDefecto())).toBe("");
    const f = {
      ...filtrosPorDefecto(),
      mercado: "faltas_recibidas" as const,
      linea: 2.5,
      liga: 3,
      ventana: "U5" as const,
      titulares: true,
      cond: "partido" as const,
      hrMin: 0.8,
      alcance: "club" as const,
      n: 48,
    };
    const qs = serializarFiltrosTendencias(f);
    expect(qs).toContain("comp=club");
    expect(filtrosPorDefecto().alcance).toBe("liga");
    expect(parsearFiltrosTendencias(new URLSearchParams(qs))).toEqual(f);
  });
  it("valores inválidos caen al defecto y la línea se normaliza", () => {
    const f = parsearFiltrosTendencias({ mercado: "nada", linea: "1,7", hr: "300", ventana: "U99", n: "-3", liga: "abc" });
    expect(f.mercado).toBe("remates");
    expect(f.linea).toBe(1.5);
    expect(f.hrMin).toBe(0.6);
    expect(f.ventana).toBe("U10");
    expect(f.n).toBe(POR_PAGINA);
    expect(f.liga).toBeNull();
    expect(parsearFiltrosTendencias({ linea: "0" }).linea).toBe(0.5);
  });
  it("vista equipos: mercados propios, sin 'titulares'", () => {
    const f = parsearFiltrosTendencias({ vista: "equipos", mercado: "btts", titulares: "1" });
    expect(f.mercado).toBe("btts");
    expect(f.linea).toBe(0.5);
    expect(f.titulares).toBe(false);
    expect(parsearFiltrosTendencias({ vista: "equipos", mercado: "entradas" }).mercado).toBe("goles");
    expect(parsearFiltrosTendencias({ vista: "equipos", mercado: "corners" }).linea).toBe(4.5);
  });
  it("cambiar de mercado reinicia línea y página; cambiar liga borra el partido", () => {
    const f = { ...filtrosPorDefecto(), linea: 3.5, n: 72, liga: 1, partido: 7 };
    const g = cambiarFiltros(f, { mercado: "entradas" });
    expect(g.linea).toBe(1.5);
    expect(g.n).toBe(POR_PAGINA);
    expect(g.partido).toBe(7);
    expect(cambiarFiltros(f, { liga: 2 }).partido).toBeNull();
    const h = cambiarFiltros(f, { vista: "equipos" });
    expect(h.mercado).toBe("goles");
    expect(h.linea).toBe(1.5);
  });
  it("stepper de línea ±1 manteniendo x,5 y mínimo 0,5", () => {
    expect(pasoLinea(1.5, 1)).toBe(2.5);
    expect(pasoLinea(0.5, -1)).toBe(0.5);
    expect(pasoLinea(2, -1)).toBe(1);
  });
  it("rango de días", () => {
    expect(diasDelRango("2d", "2026-12-19", sumarDias)).toEqual(["2026-12-19", "2026-12-20"]);
    expect(diasDelRango("manana", "2026-12-31", sumarDias)).toEqual(["2027-01-01", "2027-01-01"]);
    expect(diasDelRango("7d", "2026-12-19", sumarDias)[1]).toBe("2026-12-25");
  });
});

describe("ranking de jugadores", () => {
  // Jugador 1: 2 remates por partido, alterna casa/fuera; el último partido de suplente con 0.
  const filas1 = serieJugador(
    Array.from({ length: 12 }, (_, i) => ({
      remates: i === 11 ? 0 : 2,
      es_local: i % 2 === 0,
      es_titular: i !== 11,
      minutos: i === 11 ? 15 : 90,
    })),
    { jugador_id: 1, equipo_id: 10 },
  );
  // Jugador 2: siempre 1 remate (nunca supera 1,5).
  const filas2 = serieJugador(
    Array.from({ length: 12 }, () => ({ remates: 1 })),
    { jugador_id: 2, equipo_id: 10 },
  );
  // Jugador 3: sólo 2 partidos (muestra insuficiente).
  const filas3 = serieJugador([{ remates: 4 }, { remates: 4 }], { jugador_id: 3, equipo_id: 10 });
  const base = {
    filas: [...filas1, ...filas2, ...filas3],
    jugadores: [jugador(1), jugador(2), jugador(3)],
    proximos: new Map([[10, prox(10, true)]]),
    onces: new Map([[1, { es_titular: true, tipo: "oficial" as const }]]),
    temporada: "2026-27",
  };
  const filtros = { mercado: "remates" as const, linea: 1.5, ventana: "U10" as const, titulares: false, cond: "todos" as const, hrMin: 0 };

  it("hit rate en la ventana, récord, P90, tira y titularidad", () => {
    const r = calcularTendenciasJugadores({ ...base, filtros });
    expect(r.map((x) => x.jugador.id)).toEqual([1, 2]);
    const t = r[0];
    expect(t.resumen.hit.aciertos).toBe(9);
    expect(t.resumen.hit.total).toBe(10);
    expect(t.titularidad).toBe("oficial");
    expect(t.tira).toHaveLength(10);
    expect(t.tira[9].es_titular).toBe(false);
    expect(t.tira[9].acierto).toBe(false);
    // P90 = 18 remates / 825 min · 90
    expect(t.resumen.p90).toBeCloseTo((18 / 825) * 90, 6);
    expect(r[1].resumen.hit.tasa).toBe(0);
  });
  it("solo titulares descarta la aparición como suplente", () => {
    const [t] = calcularTendenciasJugadores({ ...base, filtros: { ...filtros, titulares: true } });
    expect(t.resumen.hit.aciertos).toBe(10);
    expect(t.resumen.hit.total).toBe(10);
  });
  it("temporada completa junto a U10 con los mismos filtros (PLAN §1.4)", () => {
    const [t] = calcularTendenciasJugadores({ ...base, filtros });
    // 12 partidos: 11 aciertos (2 > 1,5) y el cameo de suplente con 0
    expect(t.resumen.temporada.partidos).toBe(12);
    expect(t.resumen.temporada.hit.aciertos).toBe(11);
    expect(t.resumen.temporada.hit.total).toBe(12);
    expect(t.resumen.temporada.p90).toBeCloseTo((22 / (11 * 90 + 15)) * 90, 6);
    const [tt] = calcularTendenciasJugadores({ ...base, filtros: { ...filtros, titulares: true } });
    // Solo titular: el cameo no cuenta ni en el numerador ni en el denominador
    expect(tt.resumen.temporada.hit.total).toBe(11);
    expect(tt.resumen.temporada.hit.tasa).toBe(1);
  });
  it("Solo liga por defecto: las filas de copa no entran; 'club' sí; 'todo' también selecciones", () => {
    const copa = serieJugador(
      Array.from({ length: 4 }, () => ({ remates: 0 })),
      { jugador_id: 1, equipo_id: 10, liga_id: 50 },
    ).map((f, i) => ({ ...f, partido_id: 5000 + i, fecha_utc: `2026-12-0${i + 1}T20:00:00.000Z` }));
    const tipos = { 1: "liga", 50: "copa" } as const;
    const conCopa = { ...base, filas: [...base.filas, ...copa], tipos };
    const [liga] = calcularTendenciasJugadores({ ...conCopa, filtros });
    expect(liga.resumen.temporada.partidos).toBe(12);
    expect(liga.tira.every((x) => x.partido_id < 5000)).toBe(true);
    const club = calcularTendenciasJugadores({ ...conCopa, filtros: { ...filtros, alcance: "club" } }).find((x) => x.jugador.id === 1)!;
    expect(club.resumen.temporada.partidos).toBe(16);
    expect(club.tira.filter((x) => x.partido_id >= 5000)).toHaveLength(4);
  });
  it("casa/fuera según el próximo partido (local ⇒ sólo partidos en casa)", () => {
    const [t] = calcularTendenciasJugadores({ ...base, filtros: { ...filtros, cond: "partido" } });
    expect(t.condicion).toBe("casa");
    expect(t.resumen.partidos).toBe(6);
  });
  it("hit rate mínimo y jugadores sin próximo partido", () => {
    expect(calcularTendenciasJugadores({ ...base, filtros: { ...filtros, hrMin: 0.95 } })).toHaveLength(0);
    expect(calcularTendenciasJugadores({ ...base, proximos: new Map(), filtros })).toHaveLength(0);
  });
  it("ignora otras temporadas y filas de otro equipo", () => {
    const viejas = serieJugador(
      Array.from({ length: 10 }, () => ({ remates: 5 })),
      { jugador_id: 2, equipo_id: 10, temporada: "2025-26" },
    );
    const otroEquipo = serieJugador(
      Array.from({ length: 10 }, () => ({ remates: 5 })),
      { jugador_id: 2, equipo_id: 77 },
    );
    const r = calcularTendenciasJugadores({ ...base, filas: [...filas2, ...viejas, ...otroEquipo], jugadores: [jugador(2)], filtros });
    expect(r[0].resumen.hit.aciertos).toBe(0);
  });
  it("titularidadDeOnce", () => {
    expect(titularidadDeOnce(null)).toBeNull();
    expect(titularidadDeOnce({ es_titular: false, tipo: "oficial" })).toBe("suplente");
    expect(titularidadDeOnce({ es_titular: true, tipo: "previsto" })).toBe("previsto");
  });
});

describe("ranking de equipos", () => {
  it("BTTS y córners con la ventana y la condición", () => {
    const a = serieEquipo(
      Array.from({ length: 8 }, (_, i) => ({ goles: 1, goles_encajados: i < 6 ? 1 : 0, corners: 6, es_local: i % 2 === 0 })),
      { equipo_id: 10 },
    );
    const b = serieEquipo(
      Array.from({ length: 8 }, () => ({ goles: 0, goles_encajados: 2, corners: 3 })),
      { equipo_id: 20 },
    );
    const proximos = new Map([
      [10, prox(10, true)],
      [20, prox(20, false)],
    ]);
    const btts = calcularTendenciasEquipos({
      filas: [...a, ...b],
      proximos,
      temporada: "2026-27",
      filtros: { mercado: "btts", linea: 0.5, ventana: "U10", cond: "todos", hrMin: 0 },
    });
    expect(btts[0].equipo_id).toBe(10);
    expect(btts[0].tipo).toBe("partido");
    expect(btts[0].resumen.hit.aciertos).toBe(6);
    expect(btts[1].resumen.hit.tasa).toBe(0);
    const c = calcularTendenciasEquipos({
      filas: [...a, ...b],
      proximos,
      temporada: "2026-27",
      filtros: { mercado: "corners", linea: 4.5, ventana: "U5", cond: "partido", hrMin: 0.5 },
    });
    expect(c).toHaveLength(1);
    expect(c[0].tipo).toBe("equipo");
    expect(c[0].condicion).toBe("casa");
    expect(c[0].resumen.partidos).toBe(4);
  });
});
