import { describe, expect, it } from "vitest";
import { DemoDataSource } from "./demo";
import { cargarJornada, claveVista, esDiaDePartido, partidoEnVentanaViva } from "./jornada";

describe("partidoEnVentanaViva", () => {
  const ahora = new Date("2026-12-19T12:00:00Z");
  const p = (estado: "programado" | "en_juego" | "finalizado" | "aplazado", fecha: string, stats_completas = false) => ({ estado, fecha_utc: fecha, stats_completas });
  it("partidos de las próximas 24 h, en juego o recién terminados sin stats son 'vivos'", () => {
    expect(partidoEnVentanaViva(p("programado", "2026-12-19T20:00:00Z"), ahora)).toBe(true);
    expect(partidoEnVentanaViva(p("programado", "2026-12-22T20:00:00Z"), ahora)).toBe(false);
    expect(partidoEnVentanaViva(p("en_juego", "2026-12-19T11:00:00Z"), ahora)).toBe(true);
    expect(partidoEnVentanaViva(p("finalizado", "2026-12-19T09:00:00Z"), ahora)).toBe(true);
    expect(partidoEnVentanaViva(p("finalizado", "2026-12-19T09:00:00Z", true), ahora)).toBe(false);
    expect(partidoEnVentanaViva(p("finalizado", "2026-12-10T09:00:00Z"), ahora)).toBe(false);
    expect(partidoEnVentanaViva(p("aplazado", "2026-12-19T20:00:00Z"), ahora)).toBe(false);
  });
});

describe("cargarJornada (demo)", () => {
  it("devuelve los partidos del día pedido y las vistas de cada liga/temporada", async () => {
    const ds = new DemoDataSource();
    const hoy = await cargarJornada(ds, null);
    expect(hoy.fecha).toBe(hoy.hoy);
    for (const p of hoy.partidos) expect(hoy.vistas[claveVista(p.liga_id, p.temporada)]).toBeDefined();
    const otra = await cargarJornada(ds, "no-es-fecha");
    expect(otra.fecha).toBe(hoy.hoy);
    expect(esDiaDePartido({ hoy: "2026-12-19", fecha: "2026-12-20", partidos: hoy.partidos })).toBe(false);
    expect(esDiaDePartido({ hoy: "2026-12-19", fecha: "2026-12-19", partidos: [] })).toBe(false);
  });
});
