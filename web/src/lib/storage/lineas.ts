/**
 * Líneas seguidas en localStorage (invitados). Mismos campos que `seguimiento_lineas`
 * (sin `id`/`user_id`, que asigna la BD al sincronizar con cuenta) + `contexto`,
 * una instantánea sólo-cliente para pintar la lista sin consultar la BD.
 */
import { fechaMadrid } from "../fechas";
import { esMercadoValido } from "../mercados";
import type { EstadoLinea, Lado, ModoSeguimiento, SeguimientoLinea, TipoObjetivo } from "../types";
import { crearAlmacen, nuevoUUID, type AlmacenamientoBasico } from "./almacen";

export interface ContextoLinea {
  /** p. ej. "Nombre Jugador · Remates". */
  titulo: string;
  /** p. ej. "Equipo A vs Equipo B". */
  subtitulo?: string | null;
  fecha_utc?: string | null;
  liga_id?: number | null;
  /**
   * P(push) del modelo al seguir la línea (líneas enteras: empate ⇒ se devuelve el stake).
   * La tabla no tiene esta columna; se guarda aquí para recalcular el EV al editar la cuota.
   */
  p_push?: number | null;
}

export type LineaSeguida = Omit<SeguimientoLinea, "id" | "user_id" | "client_id"> & {
  client_id: string;
  contexto: ContextoLinea | null;
};

export type NuevaLinea = Pick<LineaSeguida, "modo" | "tipo_objetivo" | "mercado" | "linea"> &
  Partial<
    Pick<
      LineaSeguida,
      | "partido_id"
      | "jugador_id"
      | "equipo_id"
      | "lado"
      | "p_modelo"
      | "cuota_manual"
      | "ev_calculado"
      | "stake_u"
      | "stake_eur"
      | "nota"
      | "contexto"
    >
  >;

const MODOS: ModoSeguimiento[] = ["partido", "radar"];
const TIPOS: TipoObjetivo[] = ["jugador", "equipo", "partido"];
const ESTADOS: EstadoLinea[] = ["pendiente", "verde", "rojo", "anulada"];

/** Redondeos con la precisión de las columnas numeric(p,s) de la tabla. */
function r(n: number | null | undefined, dec: number): number | null {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  const f = 10 ** dec;
  return Math.round(n * f) / f;
}

/**
 * Límites (exclusivos) de las columnas numeric de `seguimiento_lineas`: cuota_manual
 * numeric(6,2), stake_u numeric(5,2), stake_eur numeric(8,2), ev_calculado numeric(6,4).
 * Un valor fuera haría fallar el upsert ('numeric field overflow') y la línea se quedaría
 * sólo en local, reintentándose en cada sincronización.
 */
export const LIMITES_LINEA = { cuota: 10_000, stake_u: 1_000, stake_eur: 1_000_000, ev: 100 } as const;

/** Valida igual que los CHECK de la tabla. Devuelve mensajes de error (vacío = válida). */
export function validarLinea(l: NuevaLinea): string[] {
  const e: string[] = [];
  if (!MODOS.includes(l.modo)) e.push("Modo no válido.");
  if (!TIPOS.includes(l.tipo_objetivo)) e.push("Tipo de objetivo no válido.");
  else if (!esMercadoValido(l.tipo_objetivo, l.mercado)) e.push("Mercado no válido para este objetivo.");
  if (!Number.isFinite(l.linea) || l.linea < 0 || l.linea > 999) e.push("Línea no válida.");
  if (l.lado && l.lado !== "mas" && l.lado !== "menos") e.push("Lado no válido.");
  if (l.tipo_objetivo === "jugador" && !l.jugador_id) e.push("Falta el jugador.");
  if (l.tipo_objetivo === "equipo" && !l.equipo_id) e.push("Falta el equipo.");
  if (l.tipo_objetivo === "partido" && !l.partido_id) e.push("Falta el partido.");
  if (l.modo === "partido" && !l.partido_id) e.push("El modo partido necesita un partido.");
  if (l.p_modelo !== undefined && l.p_modelo !== null && (l.p_modelo < 0 || l.p_modelo > 1))
    e.push("Probabilidad fuera de rango.");
  // Se comparan los valores ya redondeados como se guardan (crearLinea / numeric(p,s)).
  const cuota = r(l.cuota_manual, 2);
  const stakeU = r(l.stake_u, 2);
  const stakeEur = r(l.stake_eur, 2);
  const ev = r(l.ev_calculado, 4);
  if (cuota !== null && !(cuota > 1 && cuota < LIMITES_LINEA.cuota)) e.push("Cuota no válida.");
  if (stakeU !== null && !(stakeU >= 0 && stakeU < LIMITES_LINEA.stake_u)) e.push("Stake no válido.");
  if (stakeEur !== null && !(stakeEur >= 0 && stakeEur < LIMITES_LINEA.stake_eur)) e.push("Stake en euros fuera de rango.");
  if (ev !== null && !(Math.abs(ev) < LIMITES_LINEA.ev)) e.push("EV fuera de rango: revisa la cuota (¿falta la coma decimal?).");
  return e;
}

export function crearLinea(l: NuevaLinea, ahora: Date = new Date()): LineaSeguida {
  const errores = validarLinea(l);
  if (errores.length) throw new Error(errores.join(" "));
  const t = ahora.toISOString();
  return {
    client_id: nuevoUUID(),
    modo: l.modo,
    partido_id: l.partido_id ?? null,
    tipo_objetivo: l.tipo_objetivo,
    jugador_id: l.jugador_id ?? null,
    equipo_id: l.equipo_id ?? null,
    mercado: l.mercado,
    linea: r(l.linea, 1) as number,
    lado: (l.lado ?? "mas") as Lado,
    p_modelo: r(l.p_modelo, 4),
    cuota_manual: r(l.cuota_manual, 2),
    ev_calculado: r(l.ev_calculado, 4),
    stake_u: r(l.stake_u, 2),
    stake_eur: r(l.stake_eur, 2),
    nota: l.nota?.trim() ? l.nota.trim() : null,
    estado: "pendiente",
    valor_real: null,
    resuelta_en: null,
    creado_en: t,
    actualizado_en: t,
    contexto: l.contexto ?? null,
  };
}

function normalizarLinea(x: unknown): LineaSeguida | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.client_id !== "string" || typeof o.mercado !== "string" || typeof o.linea !== "number") return null;
  if (!MODOS.includes(o.modo as ModoSeguimiento) || !TIPOS.includes(o.tipo_objetivo as TipoObjetivo)) return null;
  const n = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? (o[k] as number) : null);
  const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : null);
  const ahora = new Date(0).toISOString();
  return {
    client_id: o.client_id,
    modo: o.modo as ModoSeguimiento,
    partido_id: n("partido_id"),
    tipo_objetivo: o.tipo_objetivo as TipoObjetivo,
    jugador_id: n("jugador_id"),
    equipo_id: n("equipo_id"),
    mercado: o.mercado,
    linea: o.linea,
    lado: o.lado === "menos" ? "menos" : "mas",
    p_modelo: n("p_modelo"),
    cuota_manual: n("cuota_manual"),
    ev_calculado: n("ev_calculado"),
    stake_u: n("stake_u"),
    stake_eur: n("stake_eur"),
    nota: s("nota"),
    estado: ESTADOS.includes(o.estado as EstadoLinea) ? (o.estado as EstadoLinea) : "pendiente",
    valor_real: n("valor_real"),
    resuelta_en: s("resuelta_en"),
    creado_en: s("creado_en") ?? ahora,
    actualizado_en: s("actualizado_en") ?? s("creado_en") ?? ahora,
    contexto:
      o.contexto && typeof o.contexto === "object" && typeof (o.contexto as ContextoLinea).titulo === "string"
        ? (o.contexto as ContextoLinea)
        : null,
  };
}

export function normalizarLineas(raw: unknown): LineaSeguida[] {
  if (!Array.isArray(raw)) return [];
  const vistos = new Set<string>();
  const res: LineaSeguida[] = [];
  for (const x of raw) {
    const l = normalizarLinea(x);
    if (l && !vistos.has(l.client_id)) {
      vistos.add(l.client_id);
      res.push(l);
    }
  }
  return res;
}

/**
 * P(push) de una línea guardada, para recalcular EV/stake al editarla igual que la
 * calculadora original (EV = p·cuota + q − 1):
 *  - línea x,5 ⇒ 0;
 *  - `contexto.p_push` si se guardó con la línea;
 *  - si no (p. ej. línea creada en otro dispositivo), se despeja de los valores guardados:
 *    q = EV + 1 − p·cuota (acotado a [0, 1 − p]).
 */
export function pushLineaGuardada(
  l: Pick<LineaSeguida, "linea" | "p_modelo" | "cuota_manual" | "ev_calculado" | "contexto">,
): number {
  if (!Number.isInteger(l.linea) || l.p_modelo === null) return 0;
  const tope = Math.max(0, 1 - l.p_modelo);
  const guardado = l.contexto?.p_push;
  if (typeof guardado === "number" && Number.isFinite(guardado)) return Math.min(tope, Math.max(0, guardado));
  if (l.cuota_manual !== null && l.ev_calculado !== null) {
    const q = l.ev_calculado + 1 - l.p_modelo * l.cuota_manual;
    // Redondeos de p (4 dec.), cuota (2) y EV (4): por debajo de ~1e-3 es ruido.
    return q > 1e-3 ? Math.min(tope, q) : 0;
  }
  return 0;
}

/** Unidades apostadas "hoy" (día civil de Madrid según `creado_en`), para el tope diario. */
export function stakeHoyU(lineas: readonly LineaSeguida[], ahora: Date = new Date()): number {
  const hoy = fechaMadrid(ahora);
  let u = 0;
  for (const l of lineas) {
    if (l.stake_u && l.stake_u > 0 && fechaMadrid(l.creado_en) === hoy) u += l.stake_u;
  }
  return Math.round(u * 100) / 100;
}

/** Campos editables por el usuario tras guardar. */
export type CambiosLinea = Partial<
  Pick<LineaSeguida, "cuota_manual" | "ev_calculado" | "stake_u" | "stake_eur" | "nota" | "modo" | "lado" | "linea">
> &
  Partial<Pick<LineaSeguida, "estado" | "valor_real" | "resuelta_en">>;

export function aplicarCambios(l: LineaSeguida, cambios: CambiosLinea, ahora: Date = new Date()): LineaSeguida {
  return { ...l, ...cambios, actualizado_en: ahora.toISOString() };
}

export const CLAVE_LINEAS = "futbol-valor:lineas";
export const VERSION_LINEAS = 1;

export function crearAlmacenLineas(almacenamiento?: () => AlmacenamientoBasico | null) {
  const almacen = crearAlmacen<LineaSeguida[]>({
    clave: CLAVE_LINEAS,
    version: VERSION_LINEAS,
    defecto: () => [],
    normalizar: normalizarLineas,
    // v0: array sin sobre; los registros antiguos usaban `id` en lugar de `client_id`.
    migrar: (datos) => {
      if (!Array.isArray(datos)) return null;
      return normalizarLineas(
        datos.map((d) =>
          d && typeof d === "object" && !("client_id" in d) && typeof (d as { id?: unknown }).id === "string"
            ? { ...(d as object), client_id: (d as { id: string }).id }
            : d,
        ),
      );
    },
    almacenamiento,
  });

  return {
    ...almacen,
    agregar(l: NuevaLinea, ahora: Date = new Date()): LineaSeguida {
      const nueva = crearLinea(l, ahora);
      almacen.guardar((prev) => [nueva, ...prev]);
      return nueva;
    },
    actualizar(clientId: string, cambios: CambiosLinea, ahora: Date = new Date()) {
      almacen.guardar((prev) => prev.map((l) => (l.client_id === clientId ? aplicarCambios(l, cambios, ahora) : l)));
    },
    eliminar(clientId: string) {
      almacen.guardar((prev) => prev.filter((l) => l.client_id !== clientId));
    },
    reemplazar(lineas: LineaSeguida[]) {
      almacen.guardar(lineas);
    },
  };
}

export type AlmacenLineas = ReturnType<typeof crearAlmacenLineas>;
export const almacenLineas = crearAlmacenLineas();

/**
 * Línea pendiente ya seguida con el mismo objetivo, mercado, línea, lado, modo y partido
 * (evita duplicados al pulsar «★ Seguir línea» dos veces).
 */
export function buscarLineaPendiente(
  lineas: readonly LineaSeguida[],
  l: Pick<NuevaLinea, "modo" | "tipo_objetivo" | "mercado" | "linea" | "lado" | "partido_id" | "jugador_id" | "equipo_id">,
): LineaSeguida | null {
  return (
    lineas.find(
      (x) =>
        x.estado === "pendiente" &&
        x.modo === l.modo &&
        x.tipo_objetivo === l.tipo_objetivo &&
        x.mercado === l.mercado &&
        Math.abs(x.linea - l.linea) < 1e-9 &&
        x.lado === (l.lado ?? "mas") &&
        (x.jugador_id ?? null) === (l.jugador_id ?? null) &&
        (x.equipo_id ?? null) === (l.equipo_id ?? null) &&
        (l.modo === "radar" || (x.partido_id ?? null) === (l.partido_id ?? null)),
    ) ?? null
  );
}
