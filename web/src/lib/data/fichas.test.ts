/** Integración con la fuente demo: fichas de partido, equipo, árbitro y contexto de /seguimiento. */
import { describe, expect, it } from "vitest";
import { DemoDataSource } from "./demo";
import { cargarFichaEquipo } from "./equipo";
import { cargarFichaPartido } from "./partido";
import { cargarContextoLineas, parsearObjetivos } from "./seguimiento";

const AHORA = new Date("2026-12-19T11:00:00Z"); // 12:00 en Madrid
const ds = new DemoDataSource({ ahora: () => AHORA });
/** Próximo partido del equipo 107 (el calendario demo tiene fechas absolutas). */
const proximo107 = async () => (await ds.getProximoPartidoEquipo(107))!;

describe("cargarFichaPartido (demo)", () => {
  it("partido próximo: filas anteriores al inicio, onces de ambos equipos y árbitro", async () => {
    const d = await cargarFichaPartido(ds, (await proximo107()).id);
    expect(d).not.toBeNull();
    expect(d!.empezado).toBe(false);
    expect(d!.finalizado).toBe(false);
    expect(d!.filasLocal.length).toBeGreaterThan(5);
    expect(d!.filasLocal.every((f) => f.fecha_utc < d!.partido.fecha_utc)).toBe(true);
    expect(new Set(d!.jugadores.map((j) => j.equipo_id))).toEqual(new Set([d!.partido.local_id, d!.partido.visitante_id]));
    expect(Object.keys(d!.filasReales)).toHaveLength(0);
    if (d!.partido.arbitro) {
      expect(d!.arbitro?.liga?.partidos).toBeGreaterThan(0);
      expect(d!.arbitro?.ultimos.every((u) => u.partido.arbitro?.id === d!.partido.arbitro!.id)).toBe(true);
    }
  });

  it("partido terminado: filas reales del propio partido y estadísticas", async () => {
    const d = await cargarFichaPartido(ds, 101501);
    expect(d!.finalizado).toBe(true);
    expect(d!.statsPartido).toHaveLength(2);
    expect(Object.keys(d!.filasReales).length).toBeGreaterThan(10);
    expect(d!.filasLocal.every((f) => f.partido_id !== 101501)).toBe(true);
  });

  it("partido terminado: vistas, medias de liga y árbitro son la foto ANTERIOR al inicio", async () => {
    const d = await cargarFichaPartido(ds, 101501);
    const inicio = d!.partido.fecha_utc;
    const total = (vs: { condicion: string; partidos: number }[]) => vs.find((v) => v.condicion === "total")?.partidos;
    // tantos partidos en la vista como filas anteriores al inicio (sin el propio partido)
    expect(total(d!.tempLocal)).toBe(d!.filasLocal.length);
    expect(total(d!.tempVisitante)).toBe(d!.filasVisitante.length);
    const actual = await ds.getEquipoTemporada(d!.partido.local_id, d!.temporada);
    expect(total(actual)).toBeGreaterThan(total(d!.tempLocal)!);
    const filasLiga = (await ds.getStatsEquiposLiga(d!.partido.liga_id, d!.temporada)).filter((f) => f.fecha_utc < inicio);
    // v_liga_medias cuenta filas equipo-partido: sólo las anteriores al inicio
    expect(d!.ligaMedias.find((m) => m.condicion === "total")?.filas).toBe(filasLiga.length);
    if (d!.arbitro) {
      expect(d!.arbitro.ultimos.length).toBeGreaterThan(0);
      expect(d!.arbitro.ultimos.every((u) => u.partido.fecha_utc < inicio && u.partido.id !== 101501)).toBe(true);
      expect(d!.arbitro.liga?.partidos).toBe(new Set(filasLiga.map((f) => f.partido_id)).size);
    }
  });

  it("id inexistente ⇒ null", async () => {
    expect(await cargarFichaPartido(ds, 999_999_999)).toBeNull();
  });
});

describe("árbitro (demo)", () => {
  it("medias de la liga y filtro por temporada", async () => {
    const m = await ds.getMediasArbitrajeLiga(1, "2026-27");
    expect(m!.partidos).toBeGreaterThan(50);
    expect(m!.tarjetas_pp).toBeCloseTo((m!.amarillas_pp ?? 0) + (m!.rojas_pp ?? 0), 1);
    const ant = await ds.getUltimosPartidosArbitro(113, 100, "2025-26");
    expect(ant.length).toBeGreaterThan(0);
    expect(ant.every((x) => x.partido.temporada === "2025-26")).toBe(true);
    const act = await ds.getUltimosPartidosArbitro(113, 5);
    expect(act.length).toBeLessThanOrEqual(5);
    expect(act.every((x, i) => i === 0 || x.partido.fecha_utc <= act[i - 1].partido.fecha_utc)).toBe(true);
  });
});

describe("cargarFichaEquipo (demo)", () => {
  it("medias, filas de dos temporadas, últimos resultados y próximo partido con el rival", async () => {
    const d = await cargarFichaEquipo(ds, 107);
    expect(d).not.toBeNull();
    expect(d!.temporadaVistas.map((v) => v.condicion).sort()).toEqual(["local", "total", "visitante"]);
    expect(new Set(d!.filas.map((f) => f.temporada))).toEqual(new Set([d!.temporadaActual, d!.temporadaAnterior]));
    expect(d!.ultimos.length).toBe(10);
    expect(d!.ultimos.every((p) => p.stats_completas)).toBe(true);
    const prox = await proximo107();
    expect(d!.proximo?.partido_id).toBe(prox.id);
    expect(d!.proximo?.es_local).toBe(prox.local_id === 107);
    expect(d!.proximo?.rivalTotal?.condicion).toBe("total");
    expect(d!.proximo?.filasRival.length).toBeGreaterThan(0);
    expect(d!.plantilla.length).toBeGreaterThan(15);
    for (const f of d!.filas) expect(d!.equipos[f.rival_id]).toBeDefined();
    expect(await cargarFichaEquipo(ds, 999_999)).toBeNull();
  });
});

describe("contexto de /seguimiento (demo)", () => {
  it("valida la entrada y descarta entradas mal formadas", () => {
    const o = parsearObjetivos({
      lineas: [
        {
          client_id: "a",
          modo: "partido",
          tipo_objetivo: "jugador",
          partido_id: 101601,
          jugador_id: 10712,
          mercado: "remates",
          linea: 0.5,
          lado: "mas",
        },
        { client_id: "b", modo: "radar", tipo_objetivo: "jugador", jugador_id: 1, mercado: "corners", linea: 0.5 }, // mercado no válido
        { client_id: 3, tipo_objetivo: "equipo", mercado: "corners", linea: 4.5 },
        "basura",
      ],
    });
    expect(o.map((x) => x.client_id)).toEqual(["a"]);
    expect(parsearObjetivos(null)).toEqual([]);
  });

  it("partido, once, hit rate y últimos 5 por línea", async () => {
    const prox = await proximo107();
    const r = await cargarContextoLineas(ds, [
      {
        client_id: "p",
        modo: "partido",
        tipo_objetivo: "jugador",
        partido_id: prox.id,
        jugador_id: 10712,
        equipo_id: null,
        mercado: "remates",
        linea: 0.5,
        lado: "mas",
      },
      {
        client_id: "r",
        modo: "radar",
        tipo_objetivo: "equipo",
        partido_id: null,
        jugador_id: null,
        equipo_id: 107,
        mercado: "corners",
        linea: 4.5,
        lado: "mas",
      },
      {
        client_id: "t",
        modo: "partido",
        tipo_objetivo: "partido",
        partido_id: 101501,
        jugador_id: null,
        equipo_id: null,
        mercado: "goles_total",
        linea: 2.5,
        lado: "menos",
      },
    ]);
    const p = r.lineas.p;
    expect(p.partido?.id).toBe(prox.id);
    expect(p.partido?.empezado).toBe(false);
    expect(p.once).toMatch(/^(previsto|oficial)_(titular|suplente)$|^(sin_once|fuera_previsto|no_convocado)$/);
    expect(p.hit!.total).toBeGreaterThan(0);
    expect(p.ultimos5.length).toBeLessThanOrEqual(5);
    // radar de equipo: próximo partido del equipo
    expect(r.lineas.r.partido?.id).toBe(prox.id);
    expect(r.lineas.r.once).toBeNull();
    expect(r.lineas.r.ultimos5).toHaveLength(5);
    // total de partido: partido terminado con marcador
    expect(r.lineas.t.partido?.stats_completas).toBe(true);
    expect(r.lineas.t.partido?.goles_local).not.toBeNull();
    // nombres de rivales para las tiras
    for (const it of r.lineas.r.ultimos5) expect(r.equipos[it.rival_id]).toBeDefined();
  });
});
