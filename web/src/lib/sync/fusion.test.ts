import { describe, expect, it } from "vitest";
import { BANCA_POR_DEFECTO, restablecerBanca } from "../engine/banca";
import type { LineaSeguida } from "../storage/lineas";
import {
  bancaRemotaUtil,
  diferenciaLineas,
  filaALinea,
  firmaLinea,
  fusionarBanca,
  fusionarLineas,
  instantaneaLineas,
  lineaAFila,
  podarTombstones,
  type FilaLineaRemota,
} from "./fusion";

const USER = "00000000-0000-0000-0000-000000000001";

function linea(id: string, p: Partial<LineaSeguida> = {}): LineaSeguida {
  return {
    client_id: id,
    modo: "partido",
    partido_id: 101,
    tipo_objetivo: "jugador",
    jugador_id: 7,
    equipo_id: null,
    mercado: "remates",
    linea: 1.5,
    lado: "mas",
    p_modelo: 0.55,
    cuota_manual: 2,
    ev_calculado: 0.1,
    stake_u: 0.75,
    stake_eur: 7.5,
    nota: null,
    estado: "pendiente",
    valor_real: null,
    resuelta_en: null,
    creado_en: "2026-12-01T10:00:00.000Z",
    actualizado_en: "2026-12-01T10:00:00.000Z",
    contexto: { titulo: `Jugador ${id} · Remates · 2+`, subtitulo: "A – B", fecha_utc: "2026-12-02T20:00:00.000Z", liga_id: 1 },
    ...p,
  };
}

/** Fila remota equivalente (PostgREST devuelve `+00:00`, a veces numeric como texto). */
function fila(id: string, p: Partial<LineaSeguida> = {}, extra: Partial<FilaLineaRemota> = {}): FilaLineaRemota {
  const l = linea(id, p);
  return { ...lineaAFila(l, USER), id: `uuid-${id}`, ...extra };
}

const vacio = { tombstones: [], sincronizadas: [], ultimaSync: null };

describe("lineaAFila / filaALinea", () => {
  it("ida y vuelta conserva todos los campos sincronizables y no envía el contexto", () => {
    const l = linea("a", { nota: "ojo", estado: "verde", valor_real: 3, resuelta_en: "2026-12-02T22:00:00.000Z" });
    const f = lineaAFila(l, USER);
    expect(f).not.toHaveProperty("contexto");
    expect(f).not.toHaveProperty("id");
    expect(f.user_id).toBe(USER);
    const vuelta = filaALinea(f, l.contexto);
    expect(vuelta).toEqual(l);
  });

  it("convierte numeric devueltos como texto y usa el id si falta client_id", () => {
    const f = { ...fila("b"), linea: "2.5", cuota_manual: "1.96", client_id: null } as unknown as FilaLineaRemota;
    const l = filaALinea(f)!;
    expect(l.client_id).toBe("uuid-b");
    expect(l.linea).toBe(2.5);
    expect(l.cuota_manual).toBe(1.96);
    expect(l.contexto).toBeNull();
  });

  it("firma igual aunque la fecha venga con otro formato (+00:00)", () => {
    const l = linea("a");
    const remota = filaALinea({ ...lineaAFila(l, USER), actualizado_en: "2026-12-01T10:00:00+00:00", creado_en: "2026-12-01T10:00:00+00:00" })!;
    expect(firmaLinea(remota)).toBe(firmaLinea(l));
  });
});

describe("fusionarLineas", () => {
  it("primer inicio de sesión: sube las locales y descarga las remotas", () => {
    const r = fusionarLineas({ locales: [linea("a")], remotas: [fila("b", { creado_en: "2026-12-03T10:00:00.000Z" })], ...vacio });
    expect(r.lineas.map((l) => l.client_id)).toEqual(["b", "a"]); // más reciente primero
    expect(r.subir.map((l) => l.client_id)).toEqual(["a"]);
    expect(r.borrarRemotas).toEqual([]);
    expect(r.sincronizadas).toEqual(["a", "b"]);
    expect(r.lineas.find((l) => l.client_id === "b")!.contexto).toBeNull();
  });

  it("última escritura gana: remota más reciente sustituye a la local (conservando el contexto local)", () => {
    const local = linea("a", { cuota_manual: 2 });
    const r = fusionarLineas({
      locales: [local],
      remotas: [fila("a", { cuota_manual: 2.4, actualizado_en: "2026-12-01T12:00:00.000Z" })],
      ...vacio,
    });
    expect(r.lineas[0].cuota_manual).toBe(2.4);
    expect(r.lineas[0].contexto).toEqual(local.contexto);
    expect(r.subir).toEqual([]);
  });

  it("última escritura gana: local más reciente se mantiene y se sube", () => {
    const local = linea("a", { nota: "editada", actualizado_en: "2026-12-01T13:00:00.000Z" });
    const r = fusionarLineas({ locales: [local], remotas: [fila("a", { actualizado_en: "2026-12-01T12:00:00.000Z" })], ...vacio });
    expect(r.lineas[0].nota).toBe("editada");
    expect(r.subir.map((l) => l.client_id)).toEqual(["a"]);
  });

  it("empate de actualizado_en: se queda la remota y no se sube nada", () => {
    const r = fusionarLineas({ locales: [linea("a", { nota: "x" })], remotas: [fila("a", { nota: "y" })], ...vacio });
    expect(r.lineas[0].nota).toBe("y");
    expect(r.subir).toEqual([]);
  });

  it("la resolución del servidor (estado verde, más reciente) llega al dispositivo", () => {
    const r = fusionarLineas({
      locales: [linea("a")],
      remotas: [fila("a", { estado: "verde", valor_real: 3, resuelta_en: "2026-12-02T23:00:00.000Z", actualizado_en: "2026-12-02T23:00:00.000Z" })],
      ...vacio,
    });
    expect(r.lineas[0]).toMatchObject({ estado: "verde", valor_real: 3 });
  });

  it("borrado local (tombstone posterior) se propaga a la cuenta", () => {
    const r = fusionarLineas({
      locales: [],
      remotas: [fila("a")],
      tombstones: [{ client_id: "a", en: "2026-12-01T11:00:00.000Z" }],
      sincronizadas: [],
      ultimaSync: null,
    });
    expect(r.lineas).toEqual([]);
    expect(r.borrarRemotas).toEqual(["a"]);
    // El tombstone sigue hasta que el borrado remoto se confirme.
    expect(r.tombstones).toEqual([{ client_id: "a", en: "2026-12-01T11:00:00.000Z" }]);
    expect(r.sincronizadas).toEqual([]);
  });

  it("si la remota se editó después del borrado local, gana la remota (última escritura)", () => {
    const r = fusionarLineas({
      locales: [],
      remotas: [fila("a", { actualizado_en: "2026-12-01T12:00:00.000Z" })],
      tombstones: [{ client_id: "a", en: "2026-12-01T11:00:00.000Z" }],
      sincronizadas: [],
      ultimaSync: null,
    });
    expect(r.lineas.map((l) => l.client_id)).toEqual(["a"]);
    expect(r.borrarRemotas).toEqual([]);
    expect(r.tombstones).toEqual([]);
  });

  it("borrada en otro dispositivo: desaparece también aquí si no se editó después de la última sync", () => {
    const r = fusionarLineas({
      locales: [linea("a"), linea("b")],
      remotas: [fila("b")],
      tombstones: [],
      sincronizadas: ["a", "b"],
      ultimaSync: "2026-12-01T12:00:00.000Z",
    });
    expect(r.lineas.map((l) => l.client_id)).toEqual(["b"]);
    expect(r.borradasLocales).toEqual(["a"]);
    expect(r.subir).toEqual([]);
  });

  it("borrada en otro dispositivo pero editada aquí después: la edición gana y se vuelve a subir", () => {
    const r = fusionarLineas({
      locales: [linea("a", { actualizado_en: "2026-12-01T13:00:00.000Z" })],
      remotas: [],
      tombstones: [],
      sincronizadas: ["a"],
      ultimaSync: "2026-12-01T12:00:00.000Z",
    });
    expect(r.lineas.map((l) => l.client_id)).toEqual(["a"]);
    expect(r.subir.map((l) => l.client_id)).toEqual(["a"]);
    expect(r.borradasLocales).toEqual([]);
  });

  it("poda los tombstones de líneas que ya no están en la cuenta", () => {
    const r = fusionarLineas({
      locales: [],
      remotas: [],
      tombstones: [{ client_id: "z", en: "2026-12-01T11:00:00.000Z" }],
      sincronizadas: [],
      ultimaSync: null,
    });
    expect(r.tombstones).toEqual([]);
  });

  it("es idempotente: fusionar el resultado con lo subido no produce más cambios", () => {
    const e = {
      locales: [linea("a", { actualizado_en: "2026-12-01T13:00:00.000Z" }), linea("c")],
      remotas: [fila("a"), fila("b", { creado_en: "2026-11-30T10:00:00.000Z" })],
      ...vacio,
    };
    const r1 = fusionarLineas(e);
    const remotas2 = r1.lineas.map((l) => lineaAFila(l, USER));
    const r2 = fusionarLineas({ locales: r1.lineas, remotas: remotas2, tombstones: r1.tombstones, sincronizadas: r1.sincronizadas, ultimaSync: "2026-12-05T00:00:00.000Z" });
    expect(r2.subir).toEqual([]);
    expect(r2.borrarRemotas).toEqual([]);
    expect(r2.borradasLocales).toEqual([]);
    expect(r2.lineas).toEqual(r1.lineas);
  });
});

describe("fusionarBanca", () => {
  const local = { ...restablecerBanca(), bank_eur: 800 };

  it("sin banca remota (o jsonb vacío) sube la local", () => {
    expect(fusionarBanca({ config: local, actualizado_en: null }, null)).toMatchObject({ subir: true, cambiaLocal: false });
    expect(fusionarBanca({ config: local, actualizado_en: null }, { banca: {}, actualizado_en: "2026-12-01T00:00:00Z" })).toMatchObject({
      subir: true,
    });
    expect(bancaRemotaUtil({ banca: {}, actualizado_en: "x" })).toBe(false);
  });

  it("banca local nunca editada cede ante la remota", () => {
    const r = fusionarBanca({ config: restablecerBanca(), actualizado_en: null }, { banca: { ...BANCA_POR_DEFECTO, bank_eur: 1200 }, actualizado_en: "2026-01-01T00:00:00Z" });
    expect(r.config.bank_eur).toBe(1200);
    expect(r).toMatchObject({ subir: false, cambiaLocal: true });
  });

  it("última escritura gana en ambos sentidos", () => {
    const remota = { banca: { ...BANCA_POR_DEFECTO, bank_eur: 1200 }, actualizado_en: "2026-12-01T10:00:00Z" };
    const ganaLocal = fusionarBanca({ config: local, actualizado_en: "2026-12-01T11:00:00Z" }, remota);
    expect(ganaLocal).toMatchObject({ subir: true, cambiaLocal: false });
    expect(ganaLocal.config.bank_eur).toBe(800);
    const ganaRemota = fusionarBanca({ config: local, actualizado_en: "2026-12-01T09:00:00Z" }, remota);
    expect(ganaRemota).toMatchObject({ subir: false, cambiaLocal: true, actualizado_en: "2026-12-01T10:00:00Z" });
    expect(ganaRemota.config.bank_eur).toBe(1200);
  });

  it("normaliza la banca remota (campos que falten o inválidos → valores por defecto)", () => {
    const r = fusionarBanca({ config: local, actualizado_en: null }, { banca: { bank_eur: 300 }, actualizado_en: "2026-12-01T10:00:00Z" });
    expect(r.config.bank_eur).toBe(300);
    expect(r.config.tramos).toEqual(BANCA_POR_DEFECTO.tramos);
  });
});

describe("diferenciaLineas (write-through)", () => {
  it("detecta nuevas, editadas y borradas con tombstone; ignora cambios sólo de contexto", () => {
    const a = linea("a");
    const b = linea("b");
    const snap = instantaneaLineas([a, b]);
    const d = diferenciaLineas(
      snap,
      [{ ...a, contexto: { titulo: "otro" } }, linea("c")],
      [{ client_id: "b", en: "2026-12-01T12:00:00.000Z" }],
    );
    expect(d.subir.map((l) => l.client_id)).toEqual(["c"]);
    expect(d.borrar).toEqual(["b"]);

    const editada = { ...a, cuota_manual: 2.2, actualizado_en: "2026-12-01T14:00:00.000Z" };
    expect(diferenciaLineas(snap, [editada, b], []).subir.map((l) => l.client_id)).toEqual(["a"]);
  });

  it("no borra en remoto una línea desaparecida sin tombstone", () => {
    expect(diferenciaLineas(instantaneaLineas([linea("a")]), [], []).borrar).toEqual([]);
  });
});

describe("podarTombstones", () => {
  it("deduplica por client_id, descarta los antiguos y limita el número", () => {
    const ahora = new Date("2026-12-19T00:00:00Z");
    const r = podarTombstones(
      [
        { client_id: "a", en: "2026-12-01T00:00:00Z" },
        { client_id: "a", en: "2026-12-10T00:00:00Z" },
        { client_id: "viejo", en: "2025-01-01T00:00:00Z" },
      ],
      ahora,
    );
    expect(r).toEqual([{ client_id: "a", en: "2026-12-10T00:00:00Z" }]);
    const muchos = Array.from({ length: 600 }, (_, i) => ({ client_id: `x${i}`, en: new Date(ahora.getTime() - i * 1000).toISOString() }));
    expect(podarTombstones(muchos, ahora)).toHaveLength(500);
  });
});
