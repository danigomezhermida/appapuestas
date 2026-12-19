/**
 * Metadatos locales de sincronización con la cuenta (Supabase Auth). Se guardan también en
 * modo invitado para que, al iniciar sesión, la fusión sepa qué se editó o borró antes:
 *   · `banca_actualizado_en`: última edición local de la banca (null = nunca editada).
 *   · `tombstones`: borrados locales de líneas (client_id + instante).
 *   · `usuario`, `sincronizadas`, `ultima_sync`: estado de la última sincronización completa.
 */
import { podarTombstones, type Tombstone } from "../sync/fusion";
import { crearAlmacen, type AlmacenamientoBasico } from "./almacen";

export interface MetaSincronizacion {
  banca_actualizado_en: string | null;
  tombstones: Tombstone[];
  usuario: string | null;
  sincronizadas: string[];
  ultima_sync: string | null;
}

export const META_SYNC_VACIA: Readonly<MetaSincronizacion> = Object.freeze({
  banca_actualizado_en: null,
  tombstones: [],
  usuario: null,
  sincronizadas: [],
  ultima_sync: null,
});

function iso(v: unknown): string | null {
  return typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null;
}

export function normalizarMeta(raw: unknown): MetaSincronizacion {
  if (!raw || typeof raw !== "object") return { ...META_SYNC_VACIA, tombstones: [], sincronizadas: [] };
  const r = raw as Record<string, unknown>;
  const tombstones = Array.isArray(r.tombstones)
    ? r.tombstones.filter(
        (x): x is Tombstone => !!x && typeof x === "object" && typeof (x as Tombstone).client_id === "string" && iso((x as Tombstone).en) !== null,
      )
    : [];
  return {
    banca_actualizado_en: iso(r.banca_actualizado_en),
    tombstones,
    usuario: typeof r.usuario === "string" ? r.usuario : null,
    sincronizadas: Array.isArray(r.sincronizadas) ? r.sincronizadas.filter((x): x is string => typeof x === "string") : [],
    ultima_sync: iso(r.ultima_sync),
  };
}

export const CLAVE_META_SYNC = "futbol-valor:sync";
export const VERSION_META_SYNC = 1;

export function crearAlmacenMetaSync(almacenamiento?: () => AlmacenamientoBasico | null) {
  const almacen = crearAlmacen<MetaSincronizacion>({
    clave: CLAVE_META_SYNC,
    version: VERSION_META_SYNC,
    defecto: () => normalizarMeta(null),
    normalizar: normalizarMeta,
    almacenamiento,
  });
  return {
    ...almacen,
    /** Marca la banca como editada ahora (antes de guardarla, para que el write-through lo vea). */
    marcarBancaEditada(ahora: Date = new Date()) {
      almacen.guardar((m) => ({ ...m, banca_actualizado_en: ahora.toISOString() }));
    },
    /** Registra el borrado de una línea por el usuario. */
    registrarBorrado(clientId: string, ahora: Date = new Date()) {
      almacen.guardar((m) => ({ ...m, tombstones: podarTombstones([{ client_id: clientId, en: ahora.toISOString() }, ...m.tombstones], ahora) }));
    },
  };
}

export const almacenMetaSync = crearAlmacenMetaSync();
