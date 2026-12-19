import { afterEach, describe, expect, it, vi } from "vitest";
import { AlmacenamientoMemoria, crearAlmacen, nuevoUUID } from "./almacen";
import { crearAlmacenBanca, CLAVE_BANCA } from "./banca";
import { crearAlmacenPreferencias, CLAVE_PREFERENCIAS } from "./preferencias";
import { restablecerBanca } from "../engine/banca";

describe("crearAlmacen", () => {
  it("lee el defecto, guarda con sobre versionado y mantiene la referencia estable", () => {
    const mem = new AlmacenamientoMemoria();
    const a = crearAlmacen<{ n: number }>({ clave: "k", version: 2, defecto: () => ({ n: 0 }), almacenamiento: () => mem });
    const v1 = a.leer();
    expect(v1).toEqual({ n: 0 });
    expect(a.leer()).toBe(v1);
    a.guardar({ n: 5 });
    expect(JSON.parse(mem.getItem("k")!)).toEqual({ v: 2, datos: { n: 5 } });
    const v2 = a.leer();
    expect(v2).toEqual({ n: 5 });
    expect(a.leer()).toBe(v2);
    a.guardar((p) => ({ n: p.n + 1 }));
    expect(a.leer().n).toBe(6);
  });

  it("migra versiones antiguas y persiste la migración", () => {
    const mem = new AlmacenamientoMemoria();
    mem.setItem("k", JSON.stringify({ v: 1, datos: { total: 7 } }));
    const migrar = vi.fn((d: unknown, desde: number) => (desde === 1 ? { n: (d as { total: number }).total } : null));
    const a = crearAlmacen<{ n: number }>({ clave: "k", version: 2, defecto: () => ({ n: 0 }), migrar, almacenamiento: () => mem });
    expect(a.leer()).toEqual({ n: 7 });
    expect(migrar).toHaveBeenCalledWith({ total: 7 }, 1);
    expect(JSON.parse(mem.getItem("k")!).v).toBe(2);
    const ref = a.leer();
    expect(a.leer()).toBe(ref);
  });

  it("JSON corrupto o versión sin migración ⇒ defecto", () => {
    const mem = new AlmacenamientoMemoria();
    mem.setItem("k", "{no json");
    const a = crearAlmacen<{ n: number }>({ clave: "k", version: 1, defecto: () => ({ n: 0 }), almacenamiento: () => mem });
    expect(a.leer()).toEqual({ n: 0 });
    mem.setItem("k", JSON.stringify({ v: 9, datos: { n: 3 } }));
    expect(a.leer()).toEqual({ n: 0 });
  });

  it("notifica a los suscriptores y sincroniza entre pestañas (evento storage)", () => {
    const mem = new AlmacenamientoMemoria();
    const target = new EventTarget();
    vi.stubGlobal("window", target);
    try {
      const a = crearAlmacen<{ n: number }>({ clave: "k", version: 1, defecto: () => ({ n: 0 }), almacenamiento: () => mem });
      const cb = vi.fn();
      const off = a.suscribir(cb);
      a.guardar({ n: 1 });
      expect(cb).toHaveBeenCalledTimes(1);
      // otra pestaña escribe directamente
      mem.setItem("k", JSON.stringify({ v: 1, datos: { n: 42 } }));
      const ev = new Event("storage");
      Object.assign(ev, { key: "k" });
      target.dispatchEvent(ev);
      expect(cb).toHaveBeenCalledTimes(2);
      expect(a.leer()).toEqual({ n: 42 });
      // otra clave no notifica
      const ev2 = new Event("storage");
      Object.assign(ev2, { key: "otra" });
      target.dispatchEvent(ev2);
      expect(cb).toHaveBeenCalledTimes(2);
      off();
      a.guardar({ n: 3 });
      expect(cb).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("restablecer borra la clave", () => {
    const mem = new AlmacenamientoMemoria();
    const a = crearAlmacen<{ n: number }>({ clave: "k", version: 1, defecto: () => ({ n: 0 }), almacenamiento: () => mem });
    a.guardar({ n: 9 });
    a.restablecer();
    expect(mem.getItem("k")).toBeNull();
    expect(a.leer()).toEqual({ n: 0 });
  });

  it("sin localStorage funciona en memoria y el snapshot de servidor es el defecto", () => {
    const a = crearAlmacen<{ n: number }>({ clave: "k", version: 1, defecto: () => ({ n: 0 }), almacenamiento: () => null });
    a.guardar({ n: 2 });
    expect(a.leer()).toEqual({ n: 2 });
    expect(a.leerServidor()).toEqual({ n: 0 });
    expect(a.leerServidor()).toBe(a.leerServidor());
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("almacenes concretos", () => {
  it("banca: migración v0 (sin sobre, EV en %)", () => {
    const mem = new AlmacenamientoMemoria();
    mem.setItem(CLAVE_BANCA, JSON.stringify({ bank_eur: 800, ev_minimo_pct: 6 }));
    const a = crearAlmacenBanca(() => mem);
    const b = a.leer();
    expect(b.bank_eur).toBe(800);
    expect(b.ev_minimo).toBeCloseTo(0.06);
    expect(b.tramos).toEqual(restablecerBanca().tramos);
  });

  it("preferencias: nunca recuerda 'temporada_anterior'", () => {
    const mem = new AlmacenamientoMemoria();
    const a = crearAlmacenPreferencias(() => mem);
    a.guardar({ ...a.leer(), ventana: "temporada_anterior", alcance: "club" });
    expect(a.leer().ventana).toBe("U10");
    expect(a.leer().alcance).toBe("club");
    mem.setItem(CLAVE_PREFERENCIAS, JSON.stringify({ v: 1, datos: { mercadoJugador: "no-existe", hitRateMin: 4 } }));
    expect(a.leer().mercadoJugador).toBe("remates");
    expect(a.leer().hitRateMin).toBe(0.6);
  });

  it("nuevoUUID tiene formato v4", () => {
    expect(nuevoUUID()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
