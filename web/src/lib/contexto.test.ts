import { describe, expect, it } from "vitest";
import { equipoTemporada, ligaMedias } from "@/test/fabricas";
import { compararArbitro, metricaConcesion, metricasCruce, rankingConcesion } from "./contexto";

describe("ranking de concesión del rival", () => {
  const liga = Array.from({ length: 9 }, (_, i) => equipoTemporada({ equipo_id: i + 1, remates_concedidos: 10 + i }));
  it("1 = el que más concede; semáforo por tercios", () => {
    const r = rankingConcesion(liga, 9, "remates_concedidos", ligaMedias())!;
    expect(r.rank).toBe(1);
    expect(r.total).toBe(9);
    expect(r.semaforo).toBe("verde");
    expect(r.media_liga).toBe(12);
    expect(rankingConcesion(liga, 5, "remates_concedidos")!.semaforo).toBe("ambar");
    expect(rankingConcesion(liga, 1, "remates_concedidos")!.semaforo).toBe("rojo");
    expect(rankingConcesion(liga, 1, "remates_concedidos")!.rank).toBe(9);
  });
  it("lado «menos»: mismo nivel de concesión, semáforo invertido", () => {
    const mucho = rankingConcesion(liga, 9, "remates_concedidos", null, "menos")!;
    expect(mucho.nivel).toBe("mucho");
    expect(mucho.semaforo).toBe("rojo");
    const poco = rankingConcesion(liga, 1, "remates_concedidos", null, "menos")!;
    expect(poco.nivel).toBe("poco");
    expect(poco.semaforo).toBe("verde");
    expect(rankingConcesion(liga, 5, "remates_concedidos", null, "menos")!.semaforo).toBe("ambar");
    expect(rankingConcesion(liga, 9, "remates_concedidos")!.nivel).toBe("mucho");
  });
    it("ignora filas local/visitante, empates comparten puesto y rival desconocido ⇒ null", () => {
    const filas = [
      ...liga,
      equipoTemporada({ equipo_id: 1, condicion: "local", remates_concedidos: 99 }),
      equipoTemporada({ equipo_id: 10, remates_concedidos: 18 }),
    ];
    expect(rankingConcesion(filas, 10, "remates_concedidos")!.rank).toBe(1);
    expect(rankingConcesion(filas, 9, "remates_concedidos")!.rank).toBe(1);
    expect(rankingConcesion(filas, 1, "remates_concedidos")!.rank).toBe(10);
    expect(rankingConcesion(filas, 404, "remates_concedidos")).toBeNull();
  });
  it("métrica de concesión por mercado (CONTRACTS §4)", () => {
    expect(metricaConcesion("jugador", "faltas_recibidas")).toBe("faltas_cometidas");
    expect(metricaConcesion("jugador", "entradas")).toBe("posesion");
    expect(metricaConcesion("equipo", "corners")).toBe("corners_concedidos");
    expect(metricaConcesion("jugador", "btts")).toBeNull();
  });
});

describe("árbitro frente a la liga", () => {
  it("medias por partido (ambos equipos) y diferencia relativa", () => {
    const c = compararArbitro(
      {
        arbitro_id: 1,
        temporada: "2026-27",
        partidos: 8,
        faltas_pp: 24.2,
        amarillas_pp: 5,
        rojas_pp: 0.25,
        tarjetas_pp: 5.25,
        penaltis: 2,
        penaltis_pp: 0.25,
      },
      ligaMedias({ faltas_cometidas: 11, tarjetas: 2 }),
    )!;
    expect(c.liga_faltas_pp).toBe(22);
    expect(c.liga_tarjetas_pp).toBe(4);
    expect(c.delta_tarjetas).toBeCloseTo(0.3125);
    expect(c.delta_faltas).toBeCloseTo(0.1);
    expect(compararArbitro(null, null)).toBeNull();
  });
});

describe("métricas del cruce (Jornada)", () => {
  it("local en casa vs visitante fuera", () => {
    const filas = [
      equipoTemporada({ equipo_id: 1, condicion: "local", goles: 2, goles_encajados: 1, btts_rate: 0.6, partidos: 8 }),
      equipoTemporada({ equipo_id: 1, condicion: "visitante", goles: 0.5 }),
      equipoTemporada({ equipo_id: 2, condicion: "visitante", goles: 1, goles_encajados: 2, btts_rate: 0.4, partidos: 8 }),
    ];
    const m = metricasCruce(filas, 1, 2);
    expect(m.local?.goles).toBe(2);
    expect(m.visitante?.goles).toBe(1);
    // local: (2 + 2)/2 = 2 · visitante: (1 + 1)/2 = 1
    expect(m.goles_esperados).toBe(3);
    expect(m.btts_medio).toBeCloseTo(0.5);
    expect(metricasCruce(filas, 3, 2).local).toBeNull();
    expect(metricasCruce(filas, 3, 2).goles_esperados).toBeNull();
  });
});
