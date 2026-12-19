import { describe, expect, it } from "vitest";
import { filaEquipo } from "@/test/fabricas";
import { calcularMediasArbitrajeLiga } from "./agregados";

describe("calcularMediasArbitrajeLiga", () => {
  const partido = (id: number, p: Partial<{ temporada: string; stats_completas: boolean; penaltis_local: number | null }> = {}) => ({
    id,
    temporada: "2026-27",
    stats_completas: true,
    penaltis_local: 0,
    penaltis_visitante: 0,
    ...p,
  });
  const stats = new Map([
    [
      1,
      [
        filaEquipo({ partido_id: 1, faltas_cometidas: 10, amarillas: 2, rojas: 0 }),
        filaEquipo({ partido_id: 1, faltas_cometidas: 12, amarillas: 1, rojas: 1 }),
      ],
    ],
    [
      2,
      [
        filaEquipo({ partido_id: 2, faltas_cometidas: 8, amarillas: 1, rojas: 0 }),
        filaEquipo({ partido_id: 2, faltas_cometidas: 10, amarillas: 2, rojas: 0 }),
      ],
    ],
    [3, [filaEquipo({ partido_id: 3, faltas_cometidas: 50, amarillas: 9 })]],
  ]);

  it("medias por partido (ambos equipos) sólo de la temporada y con stats completas", () => {
    const m = calcularMediasArbitrajeLiga(
      [partido(1, { penaltis_local: 1 }), partido(2), partido(3, { stats_completas: false }), partido(4, { temporada: "2025-26" })],
      stats,
      1,
      "2026-27",
    );
    expect(m).toEqual({
      liga_id: 1,
      temporada: "2026-27",
      partidos: 2,
      faltas_pp: 20,
      amarillas_pp: 3,
      rojas_pp: 0.5,
      tarjetas_pp: 3.5,
      penaltis_pp: 0.5,
    });
  });

  it("sin partidos ⇒ null", () => {
    expect(calcularMediasArbitrajeLiga([], stats, 1, "2026-27")).toBeNull();
  });
});
