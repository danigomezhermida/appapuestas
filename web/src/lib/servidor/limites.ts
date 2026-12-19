/**
 * Límites de coste para las rutas /api públicas (sin autenticación): concurrencia hacia la
 * BD, tamaño del cuerpo y tasa por cliente. La tasa es por instancia del servidor (memoria):
 * frena el abuso barato desde un mismo origen; para un límite global usa el firewall de la
 * plataforma (p. ej. Vercel Firewall) delante.
 */

/** `Promise.all(items.map(fn))` con como mucho `limite` promesas en vuelo a la vez. */
export async function mapConLimite<T, R>(items: readonly T[], limite: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const res = new Array<R>(items.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      res[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limite, items.length)) }, trabajador));
  return res;
}

/**
 * Lee el cuerpo como texto cortando en `maxBytes` (sin cargar en memoria un cuerpo enorme).
 * Devuelve null si se pasa del límite (también si Content-Length ya lo anuncia).
 */
export async function leerCuerpoLimitado(req: Request, maxBytes: number): Promise<string | null> {
  const declarado = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declarado) && declarado > maxBytes) return null;
  if (!req.body) return "";
  const lector = req.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await lector.cancel().catch(() => {});
      return null;
    }
    trozos.push(value);
  }
  const todo = new Uint8Array(total);
  let o = 0;
  for (const t of trozos) {
    todo.set(t, o);
    o += t.byteLength;
  }
  return new TextDecoder().decode(todo);
}

/** Limitador de ventana fija por clave (IP): `max` peticiones cada `ventanaMs`. */
export function crearLimitador({ max, ventanaMs, maxClaves = 10_000 }: { max: number; ventanaMs: number; maxClaves?: number }) {
  const cubos = new Map<string, { inicio: number; n: number }>();
  return {
    /** true si la petición entra en el límite (y la cuenta). */
    permitir(clave: string, ahora: number = Date.now()): boolean {
      const c = cubos.get(clave);
      if (!c || ahora - c.inicio >= ventanaMs) {
        if (cubos.size >= maxClaves) {
          for (const [k, v] of cubos) if (ahora - v.inicio >= ventanaMs) cubos.delete(k);
          if (cubos.size >= maxClaves) cubos.clear();
        }
        cubos.set(clave, { inicio: ahora, n: 1 });
        return true;
      }
      if (c.n >= max) return false;
      c.n++;
      return true;
    },
  };
}

/** IP del cliente según las cabeceras del proxy de la plataforma (o "anon"). */
export function claveCliente(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return (xff ? xff.split(",")[0] : req.headers.get("x-real-ip"))?.trim() || "anon";
}
