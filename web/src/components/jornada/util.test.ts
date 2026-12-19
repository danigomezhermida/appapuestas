import { describe, expect, it } from "vitest";
import { etiquetaDiaCorta, inicialesLiga, ladoPrevia, minutoEnJuego, nombreCortoPersona } from "./util";
import type { VEquipoTemporada } from "@/lib/types";

describe("jornada/util", () => {
  it("minuto aproximado en juego", () => {
    const t0 = Date.parse("2026-12-19T15:00:00Z");
    expect(minutoEnJuego("2026-12-19T15:00:00Z", t0 + 62 * 60_000 - 1)).toBe("Descanso");
    expect(minutoEnJuego("2026-12-19T15:00:00Z", t0 + 15 * 60_000)).toBe("16'");
    expect(minutoEnJuego("2026-12-19T15:00:00Z", t0 + 80 * 60_000)).toBe("63'");
    expect(minutoEnJuego("2026-12-19T15:00:00Z", t0 + 120 * 60_000)).toBe("90+'");
    expect(minutoEnJuego("2026-12-19T15:00:00Z", t0 - 60_000)).toBeNull();
  });
  it("nombres cortos de árbitro", () => {
    expect(nombreCortoPersona("Samuel Lundie")).toBe("S. Lundie");
    expect(nombreCortoPersona("Miguel Ángel Urrutia Gil")).toBe("M. Á. Urrutia Gil");
    expect(nombreCortoPersona("Pierluigi")).toBe("Pierluigi");
  });
  it("etiquetas de día e iniciales de liga", () => {
    expect(etiquetaDiaCorta("2026-12-21")).toMatchObject({ semana: "Lun", dia: "21" });
    expect(inicialesLiga("Premier League")).toBe("PL");
    expect(inicialesLiga("Bundesliga")).toBe("BU");
  });
  it("lado de vista previa: local en casa", () => {
    const fila = { equipo_id: 7, condicion: "local", partidos: 9, goles: 1.8, corners: 6, tarjetas: 1.9 } as VEquipoTemporada;
    expect(ladoPrevia([fila], 7, "local")?.valores).toEqual({ goles: 1.8, corners: 6, tarjetas: 1.9 });
    expect(ladoPrevia([fila], 7, "visitante")).toBeNull();
  });
});
