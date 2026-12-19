import { describe, expect, it } from "vitest";
import { filaEquipo, filaJugador } from "@/test/fabricas";
import {
  CONCESION_EQUIPO,
  CONCESION_JUGADOR,
  ETIQUETAS_MERCADO_JUGADOR,
  MEDIA_LIGA_DE_CONCESION,
  MERCADOS_EQUIPO,
  MERCADOS_JUGADOR,
  MERCADOS_PARTIDO,
  esMercadoValido,
  etiquetaMercado,
  lineasSugeridas,
  valorMercadoEquipo,
  valorMercadoJugador,
  valorMercadoPartido,
  valorMercadoPartidoDesdeFila,
} from "./mercados";

describe("claves de mercado (CONTRACTS §4)", () => {
  it("listas exactas", () => {
    expect([...MERCADOS_JUGADOR]).toEqual([
      "remates",
      "remates_puerta",
      "faltas_cometidas",
      "faltas_recibidas",
      "entradas",
      "tarjetas",
      "goles",
      "asistencias",
      "goles_asistencias",
    ]);
    expect([...MERCADOS_EQUIPO]).toEqual(["goles", "goles_1p", "corners", "tarjetas", "remates", "remates_puerta", "faltas_cometidas"]);
    expect([...MERCADOS_PARTIDO]).toEqual([
      "goles_total",
      "goles_1p_total",
      "corners_total",
      "tarjetas_total",
      "remates_total",
      "faltas_total",
      "btts",
    ]);
    expect(ETIQUETAS_MERCADO_JUGADOR.remates_puerta).toBe("A puerta");
    expect(ETIQUETAS_MERCADO_JUGADOR.faltas_cometidas).toBe("Faltas");
    expect(etiquetaMercado("partido", "btts")).toBe("Ambos marcan");
    expect(esMercadoValido("equipo", "entradas")).toBe(false);
    expect(esMercadoValido("jugador", "entradas")).toBe(true);
  });

  it("mapa de concesión", () => {
    expect(CONCESION_EQUIPO).toEqual({
      goles: "goles_encajados",
      goles_1p: "goles_encajados_1p",
      corners: "corners_concedidos",
      tarjetas: "tarjetas_rival",
      remates: "remates_concedidos",
      remates_puerta: "remates_puerta_concedidos",
      faltas_cometidas: "faltas_recibidas",
    });
    expect(CONCESION_JUGADOR.faltas_recibidas).toBe("faltas_cometidas");
    expect(CONCESION_JUGADOR.entradas).toBe("posesion");
    expect(CONCESION_JUGADOR.tarjetas).toBe("faltas_recibidas");
    expect(CONCESION_JUGADOR.goles_asistencias).toBe("goles_encajados");
    for (const m of Object.values(CONCESION_JUGADOR)) expect(MEDIA_LIGA_DE_CONCESION[m]).toBeDefined();
    for (const m of Object.values(CONCESION_EQUIPO)) expect(MEDIA_LIGA_DE_CONCESION[m]).toBeDefined();
  });

  it("extractores espejo de SQL", () => {
    const j = filaJugador({ amarillas: 1, rojas: null, goles: 1, asistencias: null, remates: null });
    expect(valorMercadoJugador(j, "tarjetas")).toBe(1);
    expect(valorMercadoJugador(j, "goles_asistencias")).toBe(1);
    expect(valorMercadoJugador(j, "remates")).toBeNull();
    expect(valorMercadoJugador(j, "desconocido")).toBeNull();
    const a = filaEquipo({ goles: 2, amarillas: 3, rojas: 1, corners: 7, faltas_cometidas: 10 });
    const b = filaEquipo({ goles: 0, amarillas: null, rojas: null, corners: null, faltas_cometidas: 14 });
    expect(valorMercadoEquipo(a, "tarjetas")).toBe(4);
    expect(valorMercadoPartido(a, b, "goles_total")).toBe(2);
    expect(valorMercadoPartido(a, b, "tarjetas_total")).toBe(4);
    expect(valorMercadoPartido(a, b, "corners_total")).toBeNull();
    expect(valorMercadoPartido(a, b, "faltas_total")).toBe(24);
    expect(valorMercadoPartido(a, b, "btts")).toBe(0);
    expect(valorMercadoPartidoDesdeFila(filaEquipo({ goles: 1, goles_encajados: 2 }), "btts")).toBe(1);
  });

  it("líneas sugeridas por tipo", () => {
    expect(lineasSugeridas("jugador", "tarjetas")).toEqual([0.5]);
    expect(lineasSugeridas("partido", "btts")).toEqual([0.5]);
    expect(lineasSugeridas("equipo", "corners")).toContain(4.5);
  });
});
