import { describe, expect, it } from "vitest";
import { DemoDataSource } from "./demo";
import { cargarTendencias, sinPartidosEmpezados } from "./tendencias";
import { filtrosPorDefecto } from "../tendencias";

// Sábado 19/12/2026 a las 11:00 en Madrid.
const ds = new DemoDataSource({ ahora: () => new Date("2026-12-19T10:00:00Z") });

describe("cargarTendencias (demo)", () => {
  it("jugadores: ranking ordenado, paginado y con modelo en las visibles", async () => {
    const f = { ...filtrosPorDefecto(), hrMin: 0.5 };
    const t0 = performance.now();
    const r = await cargarTendencias(ds, f);
    const ms = performance.now() - t0;
    expect(r.partidosAnalizados).toBeGreaterThan(10);
    expect(r.total).toBeGreaterThan(f.n);
    expect(r.items).toHaveLength(f.n);
    const tasas = r.items.map((x) => x.resumen.hit.tasa ?? 0);
    expect([...tasas].sort((a, b) => b - a)).toEqual(tasas);
    for (const it of r.items) {
      expect(it.resumen.hit.tasa).toBeGreaterThanOrEqual(0.5);
      expect(it.p).not.toBeNull();
      expect(it.p!).toBeGreaterThan(0);
      expect(it.p!).toBeLessThan(1);
      expect(it.tira.length).toBeLessThanOrEqual(10);
      for (const x of it.tira) expect(r.equipos[x.rival_id]).toBeDefined();
      expect(Date.parse(it.proximo.fecha_utc)).toBeGreaterThan(Date.parse("2026-12-19T10:00:00Z"));
    }
    expect(ms).toBeLessThan(3000);
  });
  it("filtro por liga y partido", async () => {
    const todos = await cargarTendencias(ds, { ...filtrosPorDefecto(), hrMin: 0 });
    const p = todos.partidos[0];
    const liga = p.liga_id;
    expect(new Set(todos.partidos.map((x) => x.liga_id)).size).toBeGreaterThan(1);
    const r = await cargarTendencias(ds, { ...filtrosPorDefecto(), hrMin: 0, liga, partido: p.id });
    expect(r.partidosAnalizados).toBe(1);
    expect(r.partidos.every((x) => x.liga_id === liga)).toBe(true);
    expect(r.items.every((x) => x.proximo.partido_id === p.id)).toBe(true);
    expect(r.items.length).toBeGreaterThan(0);
  });
  it("equipos: BTTS (mercado de partido) y córners", async () => {
    const btts = await cargarTendencias(ds, { ...filtrosPorDefecto("equipos"), mercado: "btts", linea: 0.5, hrMin: 0 });
    expect(btts.items.length).toBeGreaterThan(0);
    expect(btts.items[0].tipo).toBe("partido");
    expect(btts.items.every((x) => x.p !== null)).toBe(true);
    const c = await cargarTendencias(ds, { ...filtrosPorDefecto("equipos"), mercado: "corners", linea: 4.5, hrMin: 0, cond: "partido" });
    expect(c.items[0].tipo).toBe("equipo");
    expect(c.items.every((x) => x.condicion === (x.proximo.es_local ? "casa" : "fuera"))).toBe(true);
  });
  it("sin partidos en el rango ⇒ lista vacía", async () => {
    const tarde = new DemoDataSource({ ahora: () => new Date("2026-12-19T22:30:00Z") });
    const r = await cargarTendencias(tarde, { ...filtrosPorDefecto(), dias: "hoy" });
    expect(r.partidosAnalizados).toBe(0);
    expect(r.items).toEqual([]);
  });
});

describe("sinPartidosEmpezados", () => {
  it("quita de la caché los partidos que ya empezaron y sus tendencias", async () => {
    const r = await cargarTendencias(ds, { ...filtrosPorDefecto(), hrMin: 0 });
    expect(sinPartidosEmpezados(r, new Date("2026-12-19T10:00:00Z"))).toBe(r);
    const horas = [...new Set(r.partidos.map((p) => p.fecha_utc))].sort();
    expect(horas.length).toBeGreaterThan(1);
    const corte = new Date(horas[0]); // el primero empieza justo ahora
    const f = sinPartidosEmpezados(r, corte);
    expect(f.partidos.every((p) => Date.parse(p.fecha_utc) > corte.getTime())).toBe(true);
    expect(f.partidos.length).toBeLessThan(r.partidos.length);
    expect(f.items.every((x) => Date.parse(x.proximo.fecha_utc) > corte.getTime())).toBe(true);
    expect(f.partidosAnalizados).toBe(r.partidosAnalizados - (r.partidos.length - f.partidos.length));
  });
});

