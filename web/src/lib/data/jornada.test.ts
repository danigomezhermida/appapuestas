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

describe("cargarJornada: día pasado", () => {
  it("las vistas se calculan con los partidos ANTERIORES a ese día", async () => {
    const ds = new DemoDataSource({ ahora: () => new Date("2026-12-19T11:00:00Z") });
    const pasado = await cargarJornada(ds, "2026-11-01", "2026-12-19");
    expect(pasado.vistasAFecha).toBe(true);
    expect(pasado.partidos.length).toBeGreaterThan(0);
    const p = pasado.partidos[0];
    const v = pasado.vistas[claveVista(p.liga_id, p.temporada)];
    const total = (xs: { equipo_id: number; condicion: string; partidos: number }[]) =>
      xs.find((x) => x.equipo_id === p.local_id && x.condicion === "total")?.partidos ?? 0;
    // partidos del local jugados antes del 1/11 (ni ese día ni los posteriores)
    const previos = (await ds.getStatsEquipo(p.local_id, [p.temporada])).filter((f) => f.fecha_utc < "2026-10-31T23:00:00Z");
    expect(total(v)).toBe(previos.length);
    expect(total(await ds.getEquipoTemporada(p.local_id, p.temporada))).toBeGreaterThan(total(v));
    const futuro = await cargarJornada(ds, "2026-12-21", "2026-12-19");
    expect(futuro.vistasAFecha).toBe(false);
  });
});
