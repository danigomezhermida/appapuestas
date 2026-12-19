import { describe, expect, it } from "vitest";
import { equipoTemporada, ligaMedias, serieEquipo, serieJugador } from "@/test/fabricas";
import { poissonCdf } from "./distribuciones";
import {
  calcularPriorPosicion,
  estimarEquipo,
  estimarJugador,
  estimarPartido,
  factorRival,
  minutosEsperados,
  PARAMS_MODELO,
  PRIOR_POSICION_DEFECTO,
  type EntradaJugador,
} from "./modelo";

function base(e: Partial<EntradaJugador>): EntradaJugador {
  return {
    mercado: "remates",
    linea: 2.5,
    posicion: "DEL",
    temporada: "2026-27",
    filas: [],
    priorPosicion90: 2.5,
    esLocal: null,
    once: { estado: "titular" },
    ...e,
  };
}

describe("estimarJugador", () => {
  it("encoge hacia el prior con 450 min y usa Poisson con conteos estables", () => {
    const filas = serieJugador(Array.from({ length: 15 }, () => ({ remates: 3, minutos: 90 })));
    const est = estimarJugador(base({ filas }));
    // λ = (3·1350 + 2,5·450)/1800 = 2,875; titular 90' ⇒ μ = 2,875
    expect(est.factores.tasa90_final).toBeCloseTo(2.875, 10);
    expect(est.mu).toBeCloseTo(2.875, 10);
    expect(est.distribucion.tipo).toBe("poisson");
    expect(est.p).toBeCloseTo(1 - poissonCdf(2, 2.875), 10);
    expect(est.p_mas + est.p_menos).toBeCloseTo(1, 10);
    expect(est.muestra).toMatchObject({ partidos: 15, minutos: 1350, temporada: "2026-27", usa_temporada_anterior: false });
    expect(est.etiqueta).toBe("Estimación estadística del modelo");
  });

  it("mezcla temporada y forma reciente con w = n/(n+8)", () => {
    // 10 partidos: 5 antiguos con 1 remate, 5 recientes con 5 remates (todos 90')
    const filas = serieJugador([
      ...Array.from({ length: 5 }, () => ({ remates: 1 })),
      ...Array.from({ length: 5 }, () => ({ remates: 5 })),
    ]);
    const est = estimarJugador(base({ filas }));
    const w = 10 / 18;
    const mezcla = w * 3 + (1 - w) * 5;
    expect(est.factores.peso_temporada).toBeCloseTo(w, 12);
    expect(est.factores.tasa90_temporada).toBeCloseTo(3, 12);
    expect(est.factores.tasa90_reciente).toBeCloseTo(5, 12);
    expect(est.factores.tasa90_mezcla).toBeCloseTo(mezcla, 12);
    expect(est.factores.tasa90_final).toBeCloseTo((mezcla * 900 + 2.5 * 450) / 1350, 12);
  });

  it("con < 270 min usa la temporada anterior en el prior y lo avisa", () => {
    const filas = serieJugador([{ remates: 1, minutos: 90 }, { remates: 0, minutos: 90 }]);
    const filasAnterior = serieJugador(
      Array.from({ length: 20 }, () => ({ remates: 4, minutos: 90, temporada: "2025-26" })),
    );
    const est = estimarJugador(base({ filas, filasAnterior }));
    expect(est.muestra.usa_temporada_anterior).toBe(true);
    expect(est.muestra.partidos_temporada_anterior).toBe(20);
    expect(est.avisos.some((a) => a.includes("temporada anterior"))).toBe(true);
    // prior = (4·900 + 2,5·450)/1350 = 3,5; fuerza = 450 + 900/2 = 900 min
    expect(est.factores.tasa90_prior).toBeCloseTo(3.5, 10);
    expect(est.factores.prior_minutos).toBe(900);
    const sinAnterior = estimarJugador(base({ filas }));
    expect(sinAnterior.muestra.usa_temporada_anterior).toBe(false);
    expect(est.mu).toBeGreaterThan(sinAnterior.mu);
  });

  it("no usa la temporada anterior con ≥ 270 min", () => {
    const filas = serieJugador(Array.from({ length: 3 }, () => ({ remates: 2, minutos: 90 })));
    const filasAnterior = serieJugador([{ remates: 9, temporada: "2025-26" }]);
    expect(estimarJugador(base({ filas, filasAnterior })).muestra.usa_temporada_anterior).toBe(false);
  });

  it("factor local/visitante encogido hacia 1 con 900 min", () => {
    const filas = serieJugador(
      Array.from({ length: 16 }, (_, i) => ({ remates: i % 2 === 0 ? 4 : 2, es_local: i % 2 === 0 })),
    );
    const est = estimarJugador(base({ filas, esLocal: true }));
    // tasa casa 4 / total 3 = 1,333 con 720 min ⇒ (1,333·720 + 900)/1620
    expect(est.factores.f_local_visitante).toBeCloseTo(((4 / 3) * 720 + 900) / 1620, 10);
    const fuera = estimarJugador(base({ filas, esLocal: false }));
    expect(fuera.factores.f_local_visitante).toBeLessThan(1);
  });

  it("factor rival: concedido/media liga encogido (5 partidos) y limitado a [0,7; 1,4]", () => {
    const filas = serieJugador(Array.from({ length: 10 }, () => ({ remates: 3 })));
    const liga = ligaMedias({ remates: 12 });
    const r1 = estimarJugador(base({ filas, rivalTemporada: equipoTemporada({ remates_concedidos: 13.2, partidos: 16 }), ligaMedias: liga }));
    expect(r1.factores.f_rival).toBeCloseTo((1.1 * 16 + 5) / 21, 10);
    const r2 = estimarJugador(base({ filas, rivalTemporada: equipoTemporada({ remates_concedidos: 30, partidos: 16 }), ligaMedias: liga }));
    expect(r2.factores.f_rival).toBe(1.4);
    const r3 = estimarJugador(base({ filas, rivalTemporada: equipoTemporada({ remates_concedidos: 2, partidos: 16 }), ligaMedias: liga }));
    expect(r3.factores.f_rival).toBe(0.7);
    expect(r2.mu / r1.mu).toBeCloseTo(1.4 / r1.factores.f_rival, 10);
  });

  it("mapa de concesión: faltas recibidas del jugador ↔ faltas cometidas del rival", () => {
    const f = factorRival(equipoTemporada({ faltas_cometidas: 14, partidos: 20 }), "faltas_cometidas", ligaMedias({ faltas_cometidas: 11 }));
    expect(f.bruto).toBeCloseTo(14 / 11, 10);
    expect(f.factor).toBeCloseTo(((14 / 11) * 20 + 5) / 25, 10);
    const neutro = factorRival(null, "remates_concedidos", ligaMedias());
    expect(neutro.factor).toBe(1);
  });

  it("minutos esperados: titular (últimas 5 titularidades, tope 95), suplente y mezcla", () => {
    const filas = serieJugador([
      { es_titular: true, minutos: 90 },
      { es_titular: false, minutos: 20 },
      { es_titular: true, minutos: 70 },
      { es_titular: false, minutos: 10 },
      { es_titular: true, minutos: 80 },
    ]).reverse();
    const m = minutosEsperados(filas, "DEL");
    expect(m.titular).toBeCloseTo(80, 10);
    expect(m.suplente).toBeCloseTo(15, 10);
    expect(m.cuotaTitular).toBeCloseTo(0.6, 10);
    expect(minutosEsperados(serieJugador([{ minutos: 120 }]), "DEL").titular).toBe(PARAMS_MODELO.minutosTope);

    const tit = estimarJugador(base({ filas, once: { estado: "titular" } }));
    const sup = estimarJugador(base({ filas, once: { estado: "suplente" } }));
    const desc = estimarJugador(base({ filas, once: { estado: "desconocido" } }));
    expect(tit.factores.minutos_esperados).toBeCloseTo(80, 10);
    expect(sup.factores.minutos_esperados).toBeCloseTo(15, 10);
    expect(desc.factores.prob_titular).toBeCloseTo(0.6, 10);
    expect(desc.p).toBeCloseTo(0.6 * tit.p + 0.4 * sup.p, 10);
    expect(desc.mu).toBeCloseTo(0.6 * tit.mu + 0.4 * sup.mu, 10);
    const conProb = estimarJugador(base({ filas, once: { estado: "desconocido", prob_titular: 0.9 } }));
    expect(conProb.factores.prob_titular).toBe(0.9);
  });

  it("usa Binomial Negativa si hay sobredispersión", () => {
    const vals = [0, 0, 6, 0, 1, 7, 0, 0, 5, 1, 0, 6];
    const filas = serieJugador(vals.map((r) => ({ remates: r })));
    const est = estimarJugador(base({ filas }));
    expect(est.distribucion.tipo).toBe("binomial_negativa");
    expect(est.distribucion.phi).toBeGreaterThan(1.15);
    expect(est.distribucion.phi).toBeLessThanOrEqual(3);
    expect(est.distribucion.r).toBeCloseTo(est.mu / (est.distribucion.phi - 1), 10);
  });

  it("un cameo de 1′ con un remate no cambia φ ni la distribución (regresión)", () => {
    const vals = [2, 2, 1, 3, 2, 2, 1, 3, 2, 2];
    const titular = serieJugador(vals.map((r) => ({ remates: r, minutos: 90, es_titular: true })));
    const e = { mercado: "remates" as const, linea: 1.5, priorPosicion90: 2 };
    const sin = estimarJugador(base({ ...e, filas: titular }));
    const cameo = serieJugador([{ remates: 1, minutos: 1, es_titular: false }]).map((f) => ({
      ...f,
      fecha_utc: "2026-12-01T20:00:00.000Z",
      partido_id: 9999,
    }));
    const con = estimarJugador(base({ ...e, filas: [...titular, ...cameo] }));
    expect(sin.distribucion.tipo).toBe("poisson");
    expect(con.distribucion.tipo).toBe("poisson");
    expect(Math.abs(con.p - sin.p)).toBeLessThan(0.05);
  });

  it("sin datos usa el prior por defecto de la posición", () => {
    const est = estimarJugador(base({ filas: [], priorPosicion90: null, posicion: "DEF", mercado: "entradas", linea: 1.5 }));
    expect(est.factores.tasa90_final).toBeCloseTo(PRIOR_POSICION_DEFECTO.DEF.entradas, 10);
    expect(est.avisos.length).toBeGreaterThan(0);
  });

  it("lado 'menos' devuelve P(X < línea)", () => {
    const filas = serieJugador(Array.from({ length: 10 }, () => ({ remates: 2 })));
    const mas = estimarJugador(base({ filas, lado: "mas" }));
    const menos = estimarJugador(base({ filas, lado: "menos" }));
    expect(menos.p).toBeCloseTo(1 - mas.p, 10);
  });
});

describe("estimarEquipo", () => {
  const liga = [
    ligaMedias({ condicion: "total", goles: 1.4 }),
    ligaMedias({ condicion: "local", goles: 1.6 }),
    ligaMedias({ condicion: "visitante", goles: 1.2 }),
  ];

  it("encoge hacia la media de la liga con prior de 5 partidos", () => {
    const filas = serieEquipo(Array.from({ length: 16 }, () => ({ goles: 2 })));
    const est = estimarEquipo({ mercado: "goles", linea: 1.5, temporada: "2026-27", filas, esLocal: null, ligaMedias: liga });
    expect(est.factores.media_final).toBeCloseTo((2 * 16 + 1.4 * 5) / 21, 10);
    expect(est.mu).toBeCloseTo((2 * 16 + 1.4 * 5) / 21, 10);
  });

  it("factor local/visitante: reparto del equipo encogido hacia el de la liga", () => {
    const filas = serieEquipo(
      Array.from({ length: 16 }, (_, i) => ({ goles: i % 2 === 0 ? 3 : 1, es_local: i % 2 === 0 })),
    );
    const est = estimarEquipo({ mercado: "goles", linea: 1.5, temporada: "2026-27", filas, esLocal: true, ligaMedias: liga });
    const g = 1.6 / 1.4;
    expect(est.factores.ratio_liga_condicion).toBeCloseTo(g, 10);
    expect(est.factores.f_local_visitante).toBeCloseTo(((3 / 2) * 8 + g * 5) / 13, 10);
  });

  it("factor rival con la métrica concedida (córners → corners_concedidos)", () => {
    const filas = serieEquipo(Array.from({ length: 10 }, () => ({ corners: 5 })));
    const est = estimarEquipo({
      mercado: "corners",
      linea: 4.5,
      temporada: "2026-27",
      filas,
      esLocal: null,
      ligaMedias: [ligaMedias({ corners: 5 })],
      rivalTemporada: equipoTemporada({ corners_concedidos: 6, partidos: 10 }),
    });
    expect(est.factores.f_rival).toBeCloseTo((1.2 * 10 + 5) / 15, 10);
  });
});

describe("estimarPartido", () => {
  const liga = [ligaMedias({ condicion: "total" })];
  const filasA = serieEquipo(Array.from({ length: 10 }, () => ({ goles: 2, corners: 6 })));
  const filasB = serieEquipo(Array.from({ length: 10 }, () => ({ goles: 1, corners: 4, equipo_id: 20 })));

  it("total = suma de μ", () => {
    const est = estimarPartido({
      mercado: "corners_total",
      linea: 9.5,
      local: { temporada: "2026-27", filas: filasA, ligaMedias: liga },
      visitante: { temporada: "2026-27", filas: filasB, ligaMedias: liga },
    });
    expect(est.mu).toBeCloseTo(est.factores.mu_local + est.factores.mu_visitante, 10);
    expect(est.p_mas + est.p_menos).toBeCloseTo(1, 10);
  });

  it("BTTS = P(local ≥ 1)·P(visitante ≥ 1)", () => {
    const est = estimarPartido({
      mercado: "btts",
      linea: 0.5,
      local: { temporada: "2026-27", filas: filasA, ligaMedias: liga },
      visitante: { temporada: "2026-27", filas: filasB, ligaMedias: liga },
    });
    const pL = 1 - Math.exp(-est.factores.mu_local);
    const pV = 1 - Math.exp(-est.factores.mu_visitante);
    expect(est.factores.p_local_marca).toBeCloseTo(pL, 10);
    expect(est.p).toBeCloseTo(pL * pV, 10);
    expect(est.distribucion.tipo).toBe("btts");
  });
});

describe("calcularPriorPosicion", () => {
  it("Σ valor / Σ min · 90 por posición (≥ 900 min), si no defecto", () => {
    const filas = serieJugador(Array.from({ length: 12 }, () => ({ posicion: "DEL" as const, remates: 2, minutos: 90 })));
    const p = calcularPriorPosicion(filas);
    expect(p.DEL.remates).toBeCloseTo(2, 10);
    expect(p.DEF.remates).toBe(PRIOR_POSICION_DEFECTO.DEF.remates);
  });
});
