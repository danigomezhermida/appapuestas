import { describe, expect, it } from "vitest";
import { rangoDiaMadrid, sumarDias } from "../../fechas";
import { valorMercadoJugador } from "../../mercados";
import { DemoDataSource } from "./index";
import { calendarioDobleVuelta } from "./generador";

const AHORA = new Date("2026-12-19T11:00:00Z"); // 12:00 en Madrid
const ds = new DemoDataSource({ ahora: () => AHORA });

describe("calendario", () => {
  it("doble vuelta: cada pareja se enfrenta dos veces con localía invertida", () => {
    const ids = Array.from({ length: 20 }, (_, i) => i + 1);
    const rondas = calendarioDobleVuelta(ids);
    expect(rondas).toHaveLength(38);
    const pares = new Set<string>();
    for (const r of rondas) {
      const enRonda = new Set<number>();
      for (const [a, b] of r) {
        expect(enRonda.has(a) || enRonda.has(b)).toBe(false);
        enRonda.add(a);
        enRonda.add(b);
        pares.add(`${a}-${b}`);
      }
      expect(enRonda.size).toBe(20);
    }
    expect(pares.size).toBe(380);
  });
});

describe("DemoDataSource", () => {
  it("7 ligas reales con temporada actual 2026-27", async () => {
    const ligas = await ds.getLigas();
    expect(ligas.map((l) => l.nombre)).toEqual([
      "Premier League",
      "LaLiga EA Sports",
      "Serie A",
      "Bundesliga",
      "Ligue 1",
      "EFL Championship",
      "LaLiga Hypermotion",
    ]);
    expect(await ds.getTemporadaActual(1)).toBe("2026-27");
    expect(ds.isDemo).toBe(true);
  });

  it("partidos hoy, mañana y durante los próximos 7 días (todas las ligas juegan cada semana)", async () => {
    const ligasSemana = new Set<number>();
    for (let d = 0; d < 7; d++) {
      const r = rangoDiaMadrid(sumarDias("2026-12-19", d));
      const ps = await ds.getPartidos(r);
      expect(ps.length).toBeGreaterThan(0);
      for (const p of ps) ligasSemana.add(p.liga_id);
    }
    expect(ligasSemana.size).toBe(7);
    const hoy = await ds.getPartidos(rangoDiaMadrid("2026-12-19"));
    expect(new Set(hoy.map((p) => p.liga_id)).size).toBeGreaterThanOrEqual(2);
    // ordenados por liga y hora
    for (let i = 1; i < hoy.length; i++) {
      expect(hoy[i].liga.orden >= hoy[i - 1].liga.orden).toBe(true);
    }
    const p = hoy[0];
    expect(p.local.nombre).toBeTruthy();
    expect(p.arbitro).not.toBeNull();
  });

  it("estado visible según 'ahora' y onces previsto/oficial", async () => {
    const hoy = await ds.getPartidos(rangoDiaMadrid("2026-12-19"));
    const futuros = hoy.filter((p) => p.estado === "programado");
    expect(futuros.length).toBeGreaterThan(0);
    for (const p of futuros) {
      expect(p.goles_local).toBeNull();
      expect(p.stats_completas).toBe(false);
      expect(["previsto", "oficial"]).toContain(p.tipo_once);
      const onces = await ds.getOnces(p.id);
      expect(onces.filter((o) => o.es_titular)).toHaveLength(22);
      expect(onces.every((o) => o.tipo === p.tipo_once)).toBe(true);
    }
    const lejanos = await ds.getPartidos(rangoDiaMadrid("2026-12-24"));
    expect(lejanos.every((p) => p.tipo_once === "ninguno")).toBe(true);
    expect(await ds.getOnces(lejanos[0].id)).toEqual([]);
    // un partido de hoy jugado antes de "ahora" está finalizado (si lo hay) y sin stats si aún no terminó
    const pasados = await ds.getPartidos({ desde: "2026-11-01T00:00:00Z", hasta: AHORA.toISOString() });
    expect(pasados.every((p) => p.estado !== "programado")).toBe(true);
  });

  it("a mediados de diciembre, 14–22 jornadas jugadas por equipo", async () => {
    for (const liga of await ds.getLigas()) {
      const equipos = await ds.getEquiposLiga(liga.id);
      const filas = await ds.getStatsEquipo(equipos[0].id, ["2026-27"]);
      expect(filas.length).toBeGreaterThanOrEqual(14);
      expect(filas.length).toBeLessThanOrEqual(22);
      const ant = await ds.getStatsEquipo(equipos[0].id, ["2025-26"]);
      expect(ant.length).toBe(2 * (equipos.length - 1));
    }
  });

  it("coherencia equipo ⇄ jugadores", async () => {
    const equipos = await ds.getEquiposLiga(2);
    const pid = (await ds.getStatsEquipo(equipos[3].id, ["2026-27"]))[0].partido_id;
    const { equipos: se, jugadores: sj } = await ds.getStatsPartido(pid);
    expect(se).toHaveLength(2);
    const p = await ds.getPartido(pid);
    for (const fila of se) {
      const js = sj.filter((s) => s.equipo_id === fila.equipo_id);
      const suma = (k: "remates" | "remates_puerta" | "goles" | "faltas_cometidas" | "faltas_recibidas" | "amarillas") =>
        js.reduce((a, s) => a + (s[k] ?? 0), 0);
      expect(suma("remates")).toBe(fila.remates);
      expect(suma("remates_puerta")).toBe(fila.remates_puerta);
      expect(suma("goles")).toBe(fila.goles);
      expect(suma("faltas_cometidas")).toBe(fila.faltas_cometidas);
      expect(suma("faltas_recibidas")).toBe(fila.faltas_recibidas);
      expect(suma("amarillas")).toBe(fila.amarillas);
      expect(js.filter((s) => s.es_titular)).toHaveLength(11);
      expect(js.filter((s) => !s.es_titular).every((s) => s.minutos >= 10 && s.minutos <= 30)).toBe(true);
      const rival = se.find((x) => x.equipo_id !== fila.equipo_id)!;
      expect(fila.faltas_recibidas).toBe(rival.faltas_cometidas);
      expect(fila.goles_encajados).toBe(rival.goles);
      expect((fila.posesion ?? 0) + (rival.posesion ?? 0)).toBeCloseTo(100, 5);
    }
    const local = se.find((s) => s.es_local)!;
    expect(p?.goles_local).toBe(local.goles);
  });

  it("distribuciones realistas por posición (temporada anterior, todas las ligas grandes)", async () => {
    const filas = (await Promise.all([1, 2, 3].map((l) => ds.getStatsJugadoresLiga(l, "2025-26")))).flat();
    const p90 = (pos: string, m: string) => {
      const fs = filas.filter((f) => f.posicion === pos);
      const min = fs.reduce((a, f) => a + f.minutos, 0);
      return (fs.reduce((a, f) => a + (valorMercadoJugador(f, m) ?? 0), 0) / min) * 90;
    };
    expect(p90("DEL", "remates")).toBeGreaterThan(2);
    expect(p90("DEL", "remates")).toBeLessThan(3.2);
    expect(p90("DEF", "entradas")).toBeGreaterThan(p90("DEL", "entradas") * 2);
    expect(p90("MED", "tarjetas")).toBeGreaterThan(0.12);
    expect(p90("MED", "tarjetas")).toBeLessThan(0.32);
    const equipoFilas = (await ds.getEquiposTemporadaLiga(1, "2025-26")).filter((v) => v.condicion === "total");
    const golesMedios = equipoFilas.reduce((a, v) => a + (v.goles ?? 0), 0) / equipoFilas.length;
    expect(golesMedios).toBeGreaterThan(1.1);
    expect(golesMedios).toBeLessThan(1.8);
    const medias = await ds.getLigaMedias(1, "2025-26");
    expect(medias.map((m) => m.condicion).sort()).toEqual(["local", "total", "visitante"]);
    const corners = medias.find((m) => m.condicion === "total")!.corners!;
    expect(corners).toBeGreaterThan(4);
    expect(corners).toBeLessThan(6);
  });

  it("determinista: dos instancias con el mismo reloj dan lo mismo", async () => {
    const otra = new DemoDataSource({ ahora: () => AHORA });
    const a = await ds.getStatsJugador(10105, ["2026-27"]);
    const b = await otra.getStatsJugador(10105, ["2026-27"]);
    expect(b).toEqual(a);
    expect((await otra.getJugador(10105))?.nombre).toBe((await ds.getJugador(10105))?.nombre);
  });

  it("búsqueda sin acentos, jugadores y equipos", async () => {
    const eq = await ds.getEquipo(201);
    const ciudad = eq!.nombre_corto!;
    const r = await ds.buscar(ciudad.normalize("NFD").replace(/[\u0300-\u036f]/g, "").slice(0, 5));
    expect(r.equipos.some((e) => e.id === 201)).toBe(true);
    const j = await ds.getJugador(20105);
    const r2 = await ds.buscar(j!.nombre.split(" ").at(-1)!);
    expect(r2.jugadores.some((x) => x.id === 20105)).toBe(true);
    expect((await ds.buscar("a")).jugadores).toEqual([]);
  });

  it("árbitro: perfil de temporada y últimos partidos", async () => {
    const [p] = await ds.getPartidos({ desde: "2026-12-01T00:00:00Z", hasta: "2026-12-16T00:00:00Z", ligaIds: [2] });
    const v = await ds.getArbitroTemporada(p.arbitro_id!, "2026-27");
    expect(v?.partidos).toBeGreaterThan(0);
    expect(v?.faltas_pp).toBeGreaterThan(10);
    const ult = await ds.getUltimosPartidosArbitro(p.arbitro_id!, 5);
    expect(ult.length).toBeGreaterThan(0);
    expect(ult[0].partido.fecha_utc >= ult.at(-1)!.partido.fecha_utc).toBe(true);
  });

  it("un árbitro no pita dos partidos de la misma jornada", async () => {
    const ps = await ds.getPartidos({ desde: "2025-08-01T00:00:00Z", hasta: "2026-12-27T00:00:00Z", ligaIds: [3, 6] });
    const vistos = new Set<string>();
    for (const p of ps) {
      const k = `${p.liga_id}|${p.temporada}|${p.jornada}|${p.arbitro_id}`;
      expect(vistos.has(k)).toBe(false);
      vistos.add(k);
    }
  });

  it("próximo partido del jugador con su once", async () => {
    const prox = await ds.getProximoPartidoJugador(10101);
    expect(prox).not.toBeNull();
    expect(prox!.partido.fecha_utc > AHORA.toISOString()).toBe(true);
  });

  it("hay jugadores con < 270 min esta temporada y minutos la anterior (prior con temporada anterior)", async () => {
    const jugadores = await ds.getJugadoresEquipos([101, 102, 103, 104, 105, 106]);
    let encontrados = 0;
    for (const j of jugadores) {
      const act = await ds.getStatsJugador(j.id, ["2026-27"]);
      const ant = await ds.getStatsJugador(j.id, ["2025-26"]);
      const minAct = act.reduce((a, f) => a + f.minutos, 0);
      const minAnt = ant.reduce((a, f) => a + f.minutos, 0);
      if (minAct < 270 && minAnt > 900) encontrados++;
    }
    expect(encontrados).toBeGreaterThan(0);
  });

  it("datos para resolver líneas", async () => {
    const [p] = await ds.getPartidos({ desde: "2026-12-10T00:00:00Z", hasta: "2026-12-17T00:00:00Z", ligaIds: [1] });
    const { jugadores } = await ds.getStatsPartido(p.id);
    const d = await ds.getDatosResolucion([p.id], [jugadores[0].jugador_id]);
    expect(d.partidos[0].stats_completas).toBe(true);
    expect(d.statsEquipo).toHaveLength(2);
    expect(d.statsJugador).toHaveLength(1);
  });

  it("nombres ficticios: ningún club real conocido", async () => {
    const reales = ["Arsenal", "Chelsea", "Liverpool", "Barcelona", "Madrid", "Juventus", "Milan", "Bayern", "Dortmund", "Paris", "Marseille", "Sevilla", "Valencia", "Leeds", "Sunderland"];
    const equipos = (await Promise.all([1, 2, 3, 4, 5, 6, 7].map((l) => ds.getEquiposLiga(l)))).flat();
    expect(equipos).toHaveLength(142);
    for (const e of equipos) for (const r of reales) expect(e.nombre).not.toContain(r);
    expect(new Set(equipos.map((e) => e.nombre)).size).toBe(142);
  });

  it("calendario absoluto: un partido no cambia de fecha ni de estado al pasar la medianoche", async () => {
    const antes = new DemoDataSource({ ahora: () => new Date("2026-12-19T22:50:00Z") });
    const despues = new DemoDataSource({ ahora: () => new Date("2026-12-19T23:10:00Z") }); // 00:10 en Madrid
    const tresDias = new DemoDataSource({ ahora: () => new Date("2026-12-22T12:00:00Z") });
    const ayer = await antes.getPartidos({ desde: "2026-12-19T00:00:00Z", hasta: "2026-12-19T21:00:00Z" });
    const jugados = ayer.filter((p) => p.estado === "finalizado");
    expect(jugados.length).toBeGreaterThan(0);
    for (const p of jugados) {
      for (const otra of [despues, tresDias]) {
        const q = await otra.getPartido(p.id);
        expect(q?.fecha_utc).toBe(p.fecha_utc);
        expect(q?.estado).toBe("finalizado");
        expect([q?.goles_local, q?.goles_visitante]).toEqual([p.goles_local, p.goles_visitante]);
      }
    }
    // lo programado acaba jugándose: tres días después ya no queda nada pendiente de antes
    const pendientes = await antes.getPartidos({ desde: "2026-12-19T22:50:00Z", hasta: "2026-12-21T00:00:00Z" });
    expect(pendientes.length).toBeGreaterThan(0);
    for (const p of pendientes) expect((await tresDias.getPartido(p.id))?.estado).toBe("finalizado");
  });

  it("las temporadas no se solapan (también en verano)", async () => {
    for (const ahora of ["2027-07-10T12:00:00Z", "2027-08-20T12:00:00Z", "2026-12-19T12:00:00Z"]) {
      const d = new DemoDataSource({ ahora: () => new Date(ahora) });
      const act = await d.getTemporadaActual(1);
      const ps = await d.getPartidos({ desde: "2025-01-01T00:00:00Z", hasta: "2029-01-01T00:00:00Z", ligaIds: [1, 6] });
      const actuales = ps.filter((p) => p.temporada === act).map((p) => p.fecha_utc).sort();
      const anteriores = ps.filter((p) => p.temporada !== act).map((p) => p.fecha_utc).sort();
      expect(actuales[0] > anteriores.at(-1)!).toBe(true);
      expect(actuales[0].slice(5, 7)).toBe("08");
      expect(anteriores.at(-1)!.slice(5, 7)).toBe("05");
    }
  });

  it("onces realistas: el portero nº 1 casi siempre juega y el previsto respeta la titularidad reciente", async () => {
    let partidosEquipo = 0;
    let suplentePortero = 0;
    for (const liga of await ds.getLigas()) {
      for (const f of await ds.getStatsJugadoresLiga(liga.id, "2026-27")) {
        if (f.posicion !== "POR" || !f.es_titular) continue;
        partidosEquipo++;
        if (f.jugador_id % 100 !== 1) suplentePortero++; // el nº 1 es el primer jugador de cada plantilla
      }
    }
    expect(suplentePortero / partidosEquipo).toBeLessThan(0.08);

    const proximos = await ds.getPartidos({ desde: AHORA.toISOString(), hasta: "2026-12-21T00:00:00Z" });
    let cincoDeCinco = 0;
    let previstosSuplentes = 0;
    for (const p of proximos) {
      const onces = await ds.getOnces(p.id);
      if (!onces.length || onces[0].tipo !== "previsto") continue;
      for (const equipoId of [p.local_id, p.visitante_id]) {
        const ult = await ds.getPartidosEquipo(equipoId, { temporada: "2026-27", hasta: AHORA.toISOString(), soloCompletos: true, limite: 5 });
        if (ult.length < 5) continue;
        const stats = await ds.getStatsJugadoresEquipos([equipoId], "2026-27");
        for (const o of onces.filter((x) => x.equipo_id === equipoId)) {
          const titularSiempre = ult.every((m) => stats.some((s) => s.partido_id === m.id && s.jugador_id === o.jugador_id && s.es_titular));
          if (!titularSiempre) continue;
          cincoDeCinco++;
          if (!o.es_titular) previstosSuplentes++;
        }
        // prob_titular coherente con titular/suplente previsto
        for (const o of onces.filter((x) => x.equipo_id === equipoId)) {
          if (o.es_titular) expect(o.prob_titular).toBeGreaterThanOrEqual(0.55);
          else expect(o.prob_titular).toBeLessThanOrEqual(0.45);
        }
      }
    }
    expect(cincoDeCinco).toBeGreaterThan(50);
    expect(previstosSuplentes / cincoDeCinco).toBeLessThan(0.1);
  });

  it("cola de remates realista: delanteros < 5 remates/90 (p99) y casi ningún partido con ≥ 10", async () => {
    const tasas: number[] = [];
    for (const liga of await ds.getLigas()) {
      for (const t of ["2025-26", "2026-27"]) {
        const filas = await ds.getStatsJugadoresLiga(liga.id, t);
        expect(filas.filter((f) => (f.remates ?? 0) >= 10).length).toBeLessThanOrEqual(2);
        const porJugador = new Map<number, { min: number; rem: number }>();
        for (const f of filas) {
          if (f.posicion !== "DEL") continue;
          const x = porJugador.get(f.jugador_id) ?? { min: 0, rem: 0 };
          x.min += f.minutos;
          x.rem += f.remates ?? 0;
          porJugador.set(f.jugador_id, x);
        }
        for (const x of porJugador.values()) if (x.min >= 900) tasas.push((x.rem / x.min) * 90);
      }
    }
    tasas.sort((a, b) => a - b);
    expect(tasas.length).toBeGreaterThan(100);
    expect(tasas[Math.floor(tasas.length * 0.99)]).toBeLessThan(5);
  });
});
