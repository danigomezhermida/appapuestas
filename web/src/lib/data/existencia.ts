/**
 * Comprobación ligera de existencia de entidades para `proxy.ts` (404 real para ids que no
 * existen, antes de que empiece el streaming de la página).
 *  · Supabase: petición REST mínima (`select=id&id=eq.N`) con la clave anon, sin supabase-js.
 *  · Demo: dataset sintético cargado bajo demanda.
 * Resultados en una caché en memoria con TTL. Ante cualquier error devuelve `null` (no se sabe)
 * y la petición sigue su curso normal (la página resuelve el 404 dentro del streaming).
 */
export type TipoEntidad = "jugador" | "equipo" | "partido" | "arbitro";

const TABLA: Record<TipoEntidad, string> = { jugador: "jugadores", equipo: "equipos", partido: "partidos", arbitro: "arbitros" };
const TTL_MS = 10 * 60_000;
const MAX_ENTRADAS = 5000;
const TIMEOUT_MS = 2500;

const cache = new Map<string, { existe: boolean; hasta: number }>();

function recordar(clave: string, existe: boolean, ahora: number) {
  if (cache.size >= MAX_ENTRADAS) {
    const primera = cache.keys().next().value;
    if (primera !== undefined) cache.delete(primera);
  }
  cache.set(clave, { existe, hasta: ahora + TTL_MS });
}

export interface OpcionesExistencia {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  ahora?: number;
}

async function consultarSupabase(url: string, key: string, tipo: TipoEntidad, id: number, f: typeof fetch): Promise<boolean | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await f(`${url.replace(/\/+$/, "")}/rest/v1/${TABLA[tipo]}?select=id&id=eq.${id}&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const filas = (await res.json()) as unknown;
    return Array.isArray(filas) ? filas.length > 0 : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function consultarDemo(tipo: TipoEntidad, id: number): Promise<boolean | null> {
  try {
    const { getDataSource } = await import("./index");
    const ds = getDataSource();
    const r =
      tipo === "jugador" ? await ds.getJugador(id) : tipo === "equipo" ? await ds.getEquipo(id) : tipo === "partido" ? await ds.getPartido(id) : await ds.getArbitro(id);
    return r !== null;
  } catch {
    return null;
  }
}

/** true/false si se sabe; null si no se pudo comprobar. */
export async function existeEntidad(tipo: TipoEntidad, id: number, op: OpcionesExistencia = {}): Promise<boolean | null> {
  const ahora = op.ahora ?? Date.now();
  const clave = `${tipo}:${id}`;
  const c = cache.get(clave);
  if (c && c.hasta > ahora) return c.existe;
  const env = op.env ?? process.env;
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const r = url && key ? await consultarSupabase(url, key, tipo, id, op.fetch ?? fetch) : await consultarDemo(tipo, id);
  if (r !== null) recordar(clave, r, ahora);
  return r;
}

/** Sólo para tests. */
export function vaciarCacheExistencia() {
  cache.clear();
}
