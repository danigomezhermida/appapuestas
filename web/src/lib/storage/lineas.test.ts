import { describe, expect, it } from "vitest";
import { AlmacenamientoMemoria } from "./almacen";
import { buscarLineaPendiente, CLAVE_LINEAS, crearAlmacenLineas, crearLinea, stakeHoyU, validarLinea, type NuevaLinea } from "./lineas";

const nueva = (p: Partial<NuevaLinea> = {}): NuevaLinea => ({
  modo: "partido",
  partido_id: 10,
  tipo_objetivo: "jugador",
  jugador_id: 5,
  mercado: "remates",
  linea: 1.5,
  p_modelo: 0.612345,
  cuota_manual: 1.96,
  ev_calculado: 0.0789,
  stake_u: 0.5,
  stake_eur: 5,
  ...p,
});

describe("líneas seguidas", () => {
  it("crea con client_id uuid, estado pendiente y redondeos de la tabla", () => {
    const l = crearLinea(nueva(), new Date("2026-12-19T10:00:00Z"));
    expect(l.client_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(l.estado).toBe("pendiente");
    expect(l.lado).toBe("mas");
    expect(l.p_modelo).toBe(0.6123);
    expect(l.valor_real).toBeNull();
    expect(l.creado_en).toBe("2026-12-19T10:00:00.000Z");
  });

  it("valida como los CHECK de la tabla", () => {
    expect(validarLinea(nueva({ jugador_id: null }))).not.toHaveLength(0);
    expect(validarLinea(nueva({ tipo_objetivo: "equipo", equipo_id: null }))).not.toHaveLength(0);
    expect(validarLinea(nueva({ mercado: "corners" }))).not.toHaveLength(0);
    expect(validarLinea(nueva({ modo: "radar", partido_id: null }))).toHaveLength(0);
    expect(validarLinea(nueva({ modo: "partido", partido_id: null }))).not.toHaveLength(0);
    expect(() => crearLinea(nueva({ cuota_manual: 0.9 }))).toThrow();
  });

  it("almacén: agregar, actualizar, eliminar", () => {
    const mem = new AlmacenamientoMemoria();
    const a = crearAlmacenLineas(() => mem);
    const l = a.agregar(nueva());
    expect(a.leer()).toHaveLength(1);
    a.actualizar(l.client_id, { nota: "ojo rotaciones", stake_u: 0.25 });
    expect(a.leer()[0].nota).toBe("ojo rotaciones");
    expect(a.leer()[0].stake_u).toBe(0.25);
    a.eliminar(l.client_id);
    expect(a.leer()).toHaveLength(0);
  });

  it("migra v0 (array sin sobre con `id`)", () => {
    const mem = new AlmacenamientoMemoria();
    mem.setItem(
      CLAVE_LINEAS,
      JSON.stringify([{ id: "abc", modo: "radar", tipo_objetivo: "jugador", jugador_id: 1, mercado: "remates", linea: 0.5 }, { basura: 1 }]),
    );
    const a = crearAlmacenLineas(() => mem);
    const ls = a.leer();
    expect(ls).toHaveLength(1);
    expect(ls[0].client_id).toBe("abc");
    expect(ls[0].estado).toBe("pendiente");
    expect(JSON.parse(mem.getItem(CLAVE_LINEAS)!).v).toBe(1);
  });

  it("stake de hoy (día civil de Madrid)", () => {
    const ahora = new Date("2026-12-19T22:30:00Z"); // 23:30 en Madrid
    const ls = [
      crearLinea(nueva({ stake_u: 0.5 }), new Date("2026-12-19T08:00:00Z")),
      crearLinea(nueva({ stake_u: 0.25 }), new Date("2026-12-18T22:59:00Z")), // 23:59 del 18 en Madrid
      crearLinea(nueva({ stake_u: 1 }), new Date("2026-12-18T23:01:00Z")), // 00:01 del 19 en Madrid
    ];
    expect(stakeHoyU(ls, ahora)).toBe(1.5);
  });
  it("buscarLineaPendiente detecta duplicados pendientes", () => {
    const l = crearLinea(nueva());
    expect(buscarLineaPendiente([l], nueva())).toBe(l);
    expect(buscarLineaPendiente([l], nueva({ linea: 2.5 }))).toBeNull();
    expect(buscarLineaPendiente([l], nueva({ lado: "menos" }))).toBeNull();
    expect(buscarLineaPendiente([{ ...l, estado: "verde" }], nueva())).toBeNull();
    const r = crearLinea(nueva({ modo: "radar", partido_id: null }));
    expect(buscarLineaPendiente([r], nueva({ modo: "radar", partido_id: 55 }))).toBe(r);
  });
});
