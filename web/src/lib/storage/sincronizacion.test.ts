import { describe, expect, it } from "vitest";
import { AlmacenamientoMemoria } from "./almacen";
import { crearAlmacenMetaSync, normalizarMeta } from "./sincronizacion";

describe("metadatos de sincronización", () => {
  it("normaliza datos corruptos a valores seguros", () => {
    expect(normalizarMeta({ banca_actualizado_en: "no", tombstones: [{ client_id: 1 }, { client_id: "a", en: "2026-12-01T00:00:00Z" }], sincronizadas: ["a", 2] })).toEqual({
      banca_actualizado_en: null,
      tombstones: [{ client_id: "a", en: "2026-12-01T00:00:00Z" }],
      usuario: null,
      sincronizadas: ["a"],
      ultima_sync: null,
    });
  });

  it("marca la banca y registra borrados (deduplicados)", () => {
    const mem = new AlmacenamientoMemoria();
    const m = crearAlmacenMetaSync(() => mem);
    m.marcarBancaEditada(new Date("2026-12-19T10:00:00Z"));
    m.registrarBorrado("a", new Date("2026-12-19T10:00:00Z"));
    m.registrarBorrado("a", new Date("2026-12-19T11:00:00Z"));
    expect(m.leer().banca_actualizado_en).toBe("2026-12-19T10:00:00.000Z");
    expect(m.leer().tombstones).toEqual([{ client_id: "a", en: "2026-12-19T11:00:00.000Z" }]);
    // Persistido: otro almacén sobre el mismo backend lo lee igual.
    expect(crearAlmacenMetaSync(() => mem).leer().tombstones).toHaveLength(1);
  });
});
