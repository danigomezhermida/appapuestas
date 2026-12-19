import { describe, expect, it } from "vitest";
import { equipoTemporada, filaJugador, ligaMedias, serieEquipo, serieJugador } from "@/test/fabricas";
import {
  comparativaEquipos,
  comprimirFila,
  construirOnces,
  etiquetaEstadoOnce,
  estadoOnceModelo,
  expandirFila,
  filaTablaJugador,
  maximoFila,
  mediaXG,
  metricasDelPartido,
  tendenciaXG,
  type JugadorDelPartido,
} from "./partido";
import { filaEquipo } from "@/test/fabricas";

describe("comparativaEquipos", () => {
  const local = equipoTemporada({ condicion: "local", equipo_id: 1, goles: 2.1, goles_encajados: 0.7 });
  const visit = equipoTemporada({ condicion: "visitante", equipo_id: 2, goles: 0.9, goles_encajados: 1.8 });
  const liga = [ligaMedias({ condicion: "local", goles: 1.6 }), ligaMedias({ condicion: "visitante", goles: 1.2 })];
  const g = comparativaEquipos(local, visit, liga);
  const m = (clave: string) => g.flatMap((x) => x.metricas).find((x) => x.clave === clave)!;

  it("valores del local en casa y del visitante fuera", () => {
    expect(m("goles").local).toBe(2.1);
    expect(m("goles").visitante).toBe(0.9);
  });
  it("referencia de liga: misma condición para lo hecho, opuesta para lo concedido", () => {
    expect(m("goles").ligaLocal).toBe(1.6);
    expect(m("goles").ligaVisitante).toBe(1.2);
    // goles encajados por un local = goles que marcan los visitantes
    expect(m("goles_encajados").ligaLocal).toBe(1.2);
    expect(m("goles_encajados").ligaVisitante).toBe(1.6);
  });
  it("sin partidos ⇒ null; porcentaje con escala 1", () => {
    const vacio = comparativaEquipos(equipoTemporada({ partidos: 0 }), null, liga);
    expect(vacio[0].metricas[0].local).toBeNull();
    expect(vacio[0].metricas[0].visitante).toBeNull();
    expect(maximoFila({ ...m("btts_rate") })).toBe(1);
    expect(maximoFila({ local: 2, visitante: 1, ligaLocal: 1.5, ligaVisitante: null })).toBeCloseTo(2.2);
    expect(maximoFila({ local: null, visitante: null, ligaLocal: null, ligaVisitante: null })).toBe(1);
  });
});

describe("metricasDelPartido / tendenciaXG", () => {
  it("métricas del partido con tarjetas = amarillas + rojas", () => {
    const ms = metricasDelPartido(filaEquipo({ amarillas: 2, rojas: 1 }), filaEquipo({ amarillas: 1, rojas: 0 }));
    expect(ms.find((x) => x.etiqueta === "Tarjetas")).toMatchObject({ local: 3, visitante: 1 });
    expect(metricasDelPartido(undefined, filaEquipo())).toEqual([]);
  });
  it("últimos 10 de la temporada en orden cronológico y medias", () => {
    const filas = [
      ...serieEquipo(Array.from({ length: 12 }, (_, i) => ({ xg: i, xga: 1 }))),
      ...serieEquipo([{ temporada: "2025-26", xg: 99 }]),
    ];
    const t = tendenciaXG(filas, "2026-27");
    expect(t).toHaveLength(10);
    expect(t.map((p) => p.xg)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(mediaXG(t)).toEqual({ xg: 6.5, xga: 1 });
  });
});

describe("construirOnces", () => {
  const j = (id: number, equipo_id: number, posicion: "POR" | "DEF" | "MED" | "DEL" = "MED") => ({
    id,
    nombre: `J${id}`,
    posicion,
    dorsal: id,
    foto_url: null,
    equipo_id,
    activo: true,
  });
  const plantillas = [j(1, 10, "DEL"), j(2, 10, "POR"), j(3, 10), j(4, 20), j(5, 20), j(6, 20)];

  it("oficial › previsto › último partido › plantilla", () => {
    const r = construirOnces({
      localId: 10,
      visitanteId: 20,
      onces: [
        { equipo_id: 10, jugador_id: 1, es_titular: true, tipo: "previsto", prob_titular: 0.9, jugador: j(1, 10, "DEL") },
        { equipo_id: 10, jugador_id: 2, es_titular: true, tipo: "oficial", prob_titular: null, jugador: j(2, 10, "POR") },
        { equipo_id: 10, jugador_id: 3, es_titular: false, tipo: "oficial", prob_titular: null, jugador: j(3, 10) },
      ],
      ultimoPartido: {
        20: [
          { jugador_id: 4, es_titular: true, minutos: 90, posicion: "MED" },
          { jugador_id: 5, es_titular: false, minutos: 0, posicion: "MED" },
        ],
      },
      plantillas,
    });
    expect(r.origen).toEqual({ 10: "oficial", 20: "ultimo" });
    const locales = r.jugadores.filter((x) => x.es_local);
    // titulares primero y por posición (POR antes que DEL), suplentes al final
    expect(locales.map((x) => x.jugador.id)).toEqual([2, 1, 3]);
    const visit = r.jugadores.filter((x) => !x.es_local);
    expect(visit.map((x) => x.jugador.id)).toEqual([4]); // el suplente sin minutos no entra
    expect(etiquetaEstadoOnce(visit[0])).toBe("Titular últ. partido");
  });

  it("sin onces ni último partido: plantilla sin titularidad", () => {
    const r = construirOnces({ localId: 10, visitanteId: 20, onces: [], ultimoPartido: {}, plantillas });
    expect(r.origen[20]).toBe("plantilla");
    expect(r.jugadores.every((x) => x.es_titular === null)).toBe(true);
    expect(etiquetaEstadoOnce(r.jugadores[0])).toBe("Plantilla");
  });

  it("estado para el modelo: sólo el oficial fija titular/suplente", () => {
    expect(estadoOnceModelo({ origen: "oficial", es_titular: false, prob_titular: null })).toEqual({ estado: "suplente" });
    expect(estadoOnceModelo({ origen: "previsto", es_titular: true, prob_titular: null })).toEqual({
      estado: "desconocido",
      prob_titular: 0.85,
    });
    expect(estadoOnceModelo({ origen: "ultimo", es_titular: true, prob_titular: null })).toEqual({ estado: "desconocido" });
  });
});

describe("filas compactas y tabla de jugadores", () => {
  it("comprimir/expandir conserva los campos de mercado", () => {
    const f = filaJugador({ remates: 3, remates_puerta: 1, faltas_recibidas: 2, es_local: false, es_titular: false, minutos: 30 });
    const e = expandirFila(comprimirFila(f), f);
    expect({ ...e, xg: f.xg, xgot: f.xgot }).toEqual(f);
  });

  it("hit U10, media, p90 y corte antesDe", () => {
    const filas = serieJugador(Array.from({ length: 12 }, (_, i) => ({ remates: i % 3, minutos: 90 })));
    const jugador: Pick<JugadorDelPartido, "jugador" | "origen" | "es_titular" | "prob_titular" | "es_local"> = {
      jugador: { id: 1, nombre: "X", posicion: "DEL", dorsal: 9, foto_url: null },
      origen: "oficial",
      es_titular: true,
      prob_titular: null,
      es_local: true,
    };
    const base = {
      jugador,
      mercado: "remates" as const,
      linea: 0.5,
      lado: "mas" as const,
      temporada: "2026-27",
      filas,
      filasAnterior: [],
      prior: null,
      rivalTemporada: null,
      ligaTotal: null,
    };
    const r = filaTablaJugador(base);
    expect(r.partidos).toBe(12);
    expect(r.hitU10.total).toBe(10);
    // últimos 10 (i = 2..11): remates i%3 > 0.5 ⇒ 7 aciertos
    expect(r.hitU10.aciertos).toBe(7);
    expect(r.p90).toBeCloseTo(1, 5);
    expect(r.p).not.toBeNull();
    expect(r.p!).toBeGreaterThan(0);
    expect(r.p!).toBeLessThan(1);
    const corte = filaTablaJugador({ ...base, antesDe: filas[5].fecha_utc });
    expect(corte.partidos).toBe(5);
  });

  it("Solo partidos como titular: los cameos no cuentan en hit U10, media ni P90 (PLAN §1.3)", () => {
    // 8 titularidades con 2 remates y 4 cameos de suplente (15') con 0
    const filas = serieJugador(
      Array.from({ length: 12 }, (_, i) => (i % 3 === 2 ? { remates: 0, es_titular: false, minutos: 15 } : { remates: 2 })),
    );
    const base = {
      jugador: { jugador: { id: 1, nombre: "X", posicion: "DEL" as const, dorsal: 9, foto_url: null }, origen: "oficial" as const, es_titular: true, prob_titular: null, es_local: true },
      mercado: "remates" as const,
      linea: 1.5,
      lado: "mas" as const,
      temporada: "2026-27",
      filas,
      filasAnterior: [],
      prior: null,
      rivalTemporada: null,
      ligaTotal: null,
    };
    const todos = filaTablaJugador(base);
    expect(todos.hitU10.total).toBe(10);
    expect(todos.hitU10.aciertos).toBeLessThan(10);
    const tit = filaTablaJugador({ ...base, soloTitular: true });
    expect(tit.partidos).toBe(8);
    expect(tit.hitU10.total).toBe(8);
    expect(tit.hitU10.aciertos).toBe(8);
    expect(tit.media).toBe(2);
    expect(tit.p90).toBeCloseTo(2, 10);
    // el modelo no cambia (usa todas las apariciones)
    expect(tit.p).toBeCloseTo(todos.p!, 12);
    expect(tit.p_push).toBe(0);
    expect(filaTablaJugador({ ...base, linea: 2 }).p_push).toBeGreaterThan(0);
  });
});
