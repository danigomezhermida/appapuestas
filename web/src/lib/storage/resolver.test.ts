import { describe, expect, it } from "vitest";
import { filaEquipo, filaJugador } from "@/test/fabricas";
import { crearLinea, type NuevaLinea } from "./lineas";
import { idsPendientes, resolverLineasLocales, type DatosResolucion, type PartidoResolucion } from "./resolver";

const T0 = new Date("2026-12-19T10:00:00Z");
const linea = (p: Partial<NuevaLinea>) =>
  crearLinea({ modo: "partido", partido_id: 1, tipo_objetivo: "jugador", jugador_id: 7, mercado: "remates", linea: 1.5, ...p }, T0);

const partido = (p: Partial<PartidoResolucion> = {}): PartidoResolucion => ({
  id: 1,
  estado: "finalizado",
  stats_completas: true,
  local_id: 10,
  visitante_id: 20,
  ...p,
});

function datos(p: Partial<DatosResolucion> = {}): DatosResolucion {
  return {
    partidos: [partido()],
    statsJugador: [filaJugador({ partido_id: 1, jugador_id: 7, remates: 2, minutos: 80, amarillas: 1, rojas: 0 })],
    statsEquipo: [
      filaEquipo({ partido_id: 1, equipo_id: 10, goles: 2, corners: 6, amarillas: 2, rojas: 0, faltas_cometidas: 12 }),
      filaEquipo({ partido_id: 1, equipo_id: 20, goles: 1, corners: 3, amarillas: 3, rojas: 1, faltas_cometidas: 10 }),
    ],
    ...p,
  };
}

const AHORA = new Date("2026-12-20T09:00:00Z");

describe("resolverLineasLocales (espejo de resolver_lineas_pendientes)", () => {
  it("jugador: verde / rojo según lado", () => {
    const { lineas, resueltas } = resolverLineasLocales(
      [linea({}), linea({ lado: "menos" }), linea({ mercado: "tarjetas", linea: 0.5 })],
      datos(),
      AHORA,
    );
    expect(resueltas).toBe(3);
    expect(lineas.map((l) => [l.estado, l.valor_real])).toEqual([
      ["verde", 2],
      ["rojo", 2],
      ["verde", 1],
    ]);
    expect(lineas[0].resuelta_en).toBe(AHORA.toISOString());
  });

  it("jugador sin fila o con 0 minutos ⇒ anulada (valor null)", () => {
    const sinFila = resolverLineasLocales([linea({ jugador_id: 99 })], datos(), AHORA).lineas[0];
    expect(sinFila.estado).toBe("anulada");
    expect(sinFila.valor_real).toBeNull();
    const cero = resolverLineasLocales(
      [linea({})],
      datos({ statsJugador: [filaJugador({ partido_id: 1, jugador_id: 7, minutos: 0, remates: 0 })] }),
      AHORA,
    ).lineas[0];
    expect(cero.estado).toBe("anulada");
  });

  it("jugador sin fila y SIN filas de equipo del partido (datos incompletos) ⇒ sigue pendiente", () => {
    const r = resolverLineasLocales([linea({ jugador_id: 99 })], datos({ statsEquipo: [] }), AHORA);
    expect(r.lineas[0].estado).toBe("pendiente");
    expect(r.resueltas).toBe(0);
  });

  it("push con línea entera", () => {
    expect(resolverLineasLocales([linea({ linea: 2 })], datos(), AHORA).lineas[0].estado).toBe("anulada");
  });

  it("partido cancelado ⇒ anulada aunque no haya stats", () => {
    const r = resolverLineasLocales([linea({})], datos({ partidos: [partido({ estado: "cancelado", stats_completas: false })], statsJugador: [] }), AHORA);
    expect(r.lineas[0].estado).toBe("anulada");
  });

  it("sin stats_completas se queda pendiente", () => {
    const r = resolverLineasLocales([linea({})], datos({ partidos: [partido({ stats_completas: false })] }), AHORA);
    expect(r.resueltas).toBe(0);
    expect(r.lineas[0].estado).toBe("pendiente");
  });

  it("equipo y partido (sumas de ambas filas, BTTS)", () => {
    const ls = [
      linea({ tipo_objetivo: "equipo", equipo_id: 10, jugador_id: null, mercado: "corners", linea: 5.5 }),
      linea({ tipo_objetivo: "partido", jugador_id: null, mercado: "goles_total", linea: 2.5 }),
      linea({ tipo_objetivo: "partido", jugador_id: null, mercado: "tarjetas_total", linea: 6.5, lado: "mas" }),
      linea({ tipo_objetivo: "partido", jugador_id: null, mercado: "btts", linea: 0.5 }),
      linea({ tipo_objetivo: "partido", jugador_id: null, mercado: "faltas_total", linea: 22, lado: "mas" }),
    ];
    const r = resolverLineasLocales(ls, datos(), AHORA).lineas;
    expect(r.map((l) => [l.estado, l.valor_real])).toEqual([
      ["verde", 6],
      ["verde", 3],
      ["rojo", 6],
      ["verde", 1],
      ["anulada", 22],
    ]);
  });

  it("equipo sin fila ⇒ se reintenta (sigue pendiente)", () => {
    const r = resolverLineasLocales(
      [linea({ tipo_objetivo: "equipo", equipo_id: 33, jugador_id: null, mercado: "corners", linea: 5.5 })],
      datos(),
      AHORA,
    );
    expect(r.lineas[0].estado).toBe("pendiente");
  });

  it("ignora líneas radar o ya resueltas", () => {
    const radar = crearLinea({ modo: "radar", partido_id: 1, tipo_objetivo: "jugador", jugador_id: 7, mercado: "remates", linea: 1.5 }, T0);
    const resuelta = { ...linea({}), estado: "rojo" as const };
    const r = resolverLineasLocales([radar, resuelta], datos(), AHORA);
    expect(r.resueltas).toBe(0);
    expect(idsPendientes([radar, resuelta, linea({ partido_id: 4, jugador_id: 8 })])).toEqual({ partidos: [4], jugadores: [8] });
  });
});
