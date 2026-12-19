/**
 * Fusión entre el almacenamiento local (invitado) y la cuenta de Supabase.
 * Lógica PURA (sin red ni localStorage) para poder probarla a fondo.
 *
 * Líneas (`seguimiento_lineas`), clave = `client_id`, última escritura gana por `actualizado_en`:
 *   · En ambos lados → gana la versión con `actualizado_en` más reciente. Si la local gana, se
 *     sube. Empate → se queda la remota (fuente canónica) y no se sube nada. El `contexto`
 *     (instantánea sólo-cliente) se conserva siempre de la copia local.
 *   · Sólo local → se sube, salvo que ya estuviera sincronizada antes (`sincronizadas`) y no se
 *     haya editado después de la última sincronización: entonces se borró en otro dispositivo
 *     y se elimina también aquí.
 *   · Sólo remota → se descarga, salvo que exista una marca de borrado local (tombstone) igual o
 *     más reciente que la fila: entonces se borra en remoto.
 *
 * Banca (`preferencias_usuario.banca`, misma forma que BancaConfig): gana la de `actualizado_en`
 * más reciente. Una banca local nunca editada (sin marca de tiempo) cede ante la remota.
 */
import { normalizarBanca, type BancaConfig } from "../engine/banca";
import { normalizarLineas, type LineaSeguida } from "../storage/lineas";
import type { SeguimientoLinea } from "../types";

/** Fila tal y como se escribe en `seguimiento_lineas` (sin `id`, que pone la BD). */
export type FilaLineaRemota = Omit<SeguimientoLinea, "id"> & { id?: string };

export interface Tombstone {
  client_id: string;
  /** ISO del borrado. */
  en: string;
}

export interface EntradaFusionLineas {
  locales: readonly LineaSeguida[];
  remotas: readonly FilaLineaRemota[];
  tombstones: readonly Tombstone[];
  /** client_ids que existían en la cuenta tras la última sincronización. */
  sincronizadas: readonly string[];
  /** ISO de la última sincronización completa (null = nunca). */
  ultimaSync: string | null;
}

export interface ResultadoFusionLineas {
  /** Estado local resultante (más reciente primero por `creado_en`). */
  lineas: LineaSeguida[];
  /** Líneas a subir (upsert por user_id + client_id). */
  subir: LineaSeguida[];
  /** client_ids a borrar en remoto. */
  borrarRemotas: string[];
  /** client_ids eliminados localmente porque se borraron en otro dispositivo. */
  borradasLocales: string[];
  /** client_ids presentes en la cuenta tras aplicar la fusión. */
  sincronizadas: string[];
  /**
   * Tombstones aún necesarios: sólo los de `borrarRemotas`, hasta que el borrado remoto se
   * confirme (el resto ya no aportan nada: la fila no está en la cuenta).
   */
  tombstones: Tombstone[];
}

function t(iso: string | null | undefined): number {
  const n = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Campos que viajan a la BD (todo salvo `contexto`). */
const CAMPOS_SYNC = [
  "client_id",
  "modo",
  "partido_id",
  "tipo_objetivo",
  "jugador_id",
  "equipo_id",
  "mercado",
  "linea",
  "lado",
  "p_modelo",
  "cuota_manual",
  "ev_calculado",
  "stake_u",
  "stake_eur",
  "nota",
  "estado",
  "valor_real",
  "resuelta_en",
  "creado_en",
  "actualizado_en",
] as const satisfies readonly (keyof LineaSeguida)[];

/** Firma estable de los campos sincronizables (para detectar cambios y evitar ecos). */
export function firmaLinea(l: LineaSeguida): string {
  return JSON.stringify(CAMPOS_SYNC.map((k) => normalizarValor(l[k])));
}

/** Normaliza fechas a ms para que `…Z` y `…+00:00` comparen igual. */
function normalizarValor(v: unknown): unknown {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const n = Date.parse(v);
    return Number.isFinite(n) ? n : v;
  }
  return v;
}

/** LineaSeguida → fila para upsert. */
export function lineaAFila(l: LineaSeguida, userId: string): FilaLineaRemota {
  const fila: Record<string, unknown> = { user_id: userId };
  for (const k of CAMPOS_SYNC) fila[k] = l[k];
  return fila as FilaLineaRemota;
}

/** Fila de la BD → LineaSeguida (conservando el `contexto` local si se conoce). */
export function filaALinea(f: FilaLineaRemota, contexto: LineaSeguida["contexto"] = null): LineaSeguida | null {
  const clientId = f.client_id ?? f.id ?? null;
  if (!clientId) return null;
  const [l] = normalizarLineas([
    {
      ...f,
      client_id: clientId,
      linea: numOrNull(f.linea),
      partido_id: numOrNull(f.partido_id),
      jugador_id: numOrNull(f.jugador_id),
      equipo_id: numOrNull(f.equipo_id),
      p_modelo: numOrNull(f.p_modelo),
      cuota_manual: numOrNull(f.cuota_manual),
      ev_calculado: numOrNull(f.ev_calculado),
      stake_u: numOrNull(f.stake_u),
      stake_eur: numOrNull(f.stake_eur),
      valor_real: numOrNull(f.valor_real),
      contexto,
    },
  ]);
  return l ?? null;
}

export function fusionarLineas(e: EntradaFusionLineas): ResultadoFusionLineas {
  const locales = new Map(e.locales.map((l) => [l.client_id, l]));
  const remotas = new Map<string, LineaSeguida>();
  for (const f of e.remotas) {
    const l = filaALinea(f, locales.get(f.client_id ?? "")?.contexto ?? null);
    if (l) remotas.set(l.client_id, l);
  }
  const tombs = new Map<string, number>();
  for (const x of e.tombstones) tombs.set(x.client_id, Math.max(tombs.get(x.client_id) ?? 0, t(x.en)));
  const previas = new Set(e.sincronizadas);
  const ultima = t(e.ultimaSync);

  const resultado: LineaSeguida[] = [];
  const subir: LineaSeguida[] = [];
  const borrarRemotas: string[] = [];
  const borradasLocales: string[] = [];
  const sincronizadas = new Set<string>();
  const tombstonesUsados = new Set<string>();

  for (const [id, local] of locales) {
    const remota = remotas.get(id);
    if (remota) {
      if (t(local.actualizado_en) > t(remota.actualizado_en)) {
        resultado.push(local);
        subir.push(local);
      } else {
        resultado.push({ ...remota, contexto: local.contexto ?? remota.contexto });
      }
      sincronizadas.add(id);
    } else if (previas.has(id) && t(local.actualizado_en) <= ultima) {
      // Estaba en la cuenta y ya no: se borró en otro dispositivo sin cambios locales posteriores.
      borradasLocales.push(id);
    } else {
      resultado.push(local);
      subir.push(local);
      sincronizadas.add(id);
    }
  }

  for (const [id, remota] of remotas) {
    if (locales.has(id)) continue;
    const borrado = tombs.get(id);
    if (borrado !== undefined && borrado >= t(remota.actualizado_en)) {
      borrarRemotas.push(id);
      tombstonesUsados.add(id);
    } else {
      resultado.push(remota);
      sincronizadas.add(id);
    }
  }

  resultado.sort((a, b) => t(b.creado_en) - t(a.creado_en) || a.client_id.localeCompare(b.client_id));
  // Un tombstone sólo sirve mientras la fila siga en la cuenta (borrado remoto pendiente).
  const tombstones = e.tombstones.filter((x) => tombstonesUsados.has(x.client_id));
  return { lineas: resultado, subir, borrarRemotas, borradasLocales, sincronizadas: [...sincronizadas].sort(), tombstones };
}

// ---------------------------------------------------------------------------- banca

export interface BancaLocal {
  config: BancaConfig;
  /** ISO de la última edición local (null = nunca editada, valores por defecto). */
  actualizado_en: string | null;
}

export interface BancaRemota {
  banca: unknown;
  actualizado_en: string;
}

export interface ResultadoFusionBanca {
  config: BancaConfig;
  actualizado_en: string | null;
  /** true si hay que escribir la local en la cuenta. */
  subir: boolean;
  /** true si la local cambia (gana la remota). */
  cambiaLocal: boolean;
}

/** ¿El jsonb remoto contiene una banca de verdad (no el `{}` por defecto de la columna)? */
export function bancaRemotaUtil(b: BancaRemota | null): b is BancaRemota {
  return !!b && !!b.banca && typeof b.banca === "object" && Object.keys(b.banca as object).length > 0;
}

export function fusionarBanca(local: BancaLocal, remota: BancaRemota | null): ResultadoFusionBanca {
  if (!bancaRemotaUtil(remota)) {
    return { config: local.config, actualizado_en: local.actualizado_en, subir: true, cambiaLocal: false };
  }
  const configRemota = normalizarBanca(remota.banca);
  if (local.actualizado_en === null || t(remota.actualizado_en) >= t(local.actualizado_en)) {
    const igual = JSON.stringify(configRemota) === JSON.stringify(local.config);
    return { config: configRemota, actualizado_en: remota.actualizado_en, subir: false, cambiaLocal: !igual };
  }
  return { config: local.config, actualizado_en: local.actualizado_en, subir: true, cambiaLocal: false };
}

// ---------------------------------------------------------------------------- write-through

export interface DiferenciaLineas {
  subir: LineaSeguida[];
  borrar: string[];
}

/**
 * Cambios locales desde la última instantánea sincronizada (client_id → firma).
 * Una línea desaparecida sólo se borra en remoto si hay tombstone (borrado del usuario).
 */
export function diferenciaLineas(
  anterior: ReadonlyMap<string, string>,
  actuales: readonly LineaSeguida[],
  tombstones: readonly Tombstone[],
): DiferenciaLineas {
  const subir: LineaSeguida[] = [];
  const vistos = new Set<string>();
  for (const l of actuales) {
    vistos.add(l.client_id);
    if (anterior.get(l.client_id) !== firmaLinea(l)) subir.push(l);
  }
  const conTomb = new Set(tombstones.map((x) => x.client_id));
  const borrar = [...anterior.keys()].filter((id) => !vistos.has(id) && conTomb.has(id));
  return { subir, borrar };
}

export function instantaneaLineas(lineas: readonly LineaSeguida[]): Map<string, string> {
  return new Map(lineas.map((l) => [l.client_id, firmaLinea(l)]));
}

/** Máximo de tombstones guardados (los más recientes) y antigüedad máxima. */
export const MAX_TOMBSTONES = 500;
export const DIAS_TOMBSTONE = 180;

export function podarTombstones(xs: readonly Tombstone[], ahora: Date = new Date()): Tombstone[] {
  const limite = ahora.getTime() - DIAS_TOMBSTONE * 86_400_000;
  const porId = new Map<string, Tombstone>();
  for (const x of xs) {
    if (t(x.en) < limite) continue;
    const prev = porId.get(x.client_id);
    if (!prev || t(x.en) > t(prev.en)) porId.set(x.client_id, x);
  }
  return [...porId.values()].sort((a, b) => t(b.en) - t(a.en)).slice(0, MAX_TOMBSTONES);
}
