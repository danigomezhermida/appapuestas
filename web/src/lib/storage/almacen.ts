/**
 * Almacén tipado sobre localStorage con versión de esquema, migraciones y
 * sincronización entre pestañas (evento `storage`). Pensado para useSyncExternalStore:
 * `leer()` devuelve la MISMA referencia mientras el contenido no cambie.
 *
 * Formato en disco: { "v": <versión>, "datos": <T> }.
 * Un valor sin sobre (formato heredado) se trata como versión 0.
 */

export interface AlmacenamientoBasico {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

export interface OpcionesAlmacen<T> {
  /** Clave de localStorage. */
  clave: string;
  /** Versión actual del esquema. */
  version: number;
  /** Valor por defecto (debe devolver un objeto nuevo en cada llamada). */
  defecto: () => T;
  /**
   * Migra datos de una versión anterior (o desconocida) a la actual. Si no se define,
   * los datos de otra versión se descartan en favor del defecto.
   */
  migrar?: (datos: unknown, desdeVersion: number) => T | null;
  /** Normaliza/valida datos de la versión actual (p. ej. rellenar campos nuevos). */
  normalizar?: (datos: unknown) => T;
  /** Backend (por defecto `window.localStorage`, si existe). */
  almacenamiento?: () => AlmacenamientoBasico | null;
}

export interface Almacen<T> {
  readonly clave: string;
  readonly version: number;
  leer(): T;
  /** Snapshot para SSR: siempre el valor por defecto (estable). */
  leerServidor(): T;
  guardar(valor: T | ((previo: T) => T)): void;
  restablecer(): void;
  suscribir(cb: () => void): () => void;
}

interface Sobre {
  v: number;
  datos: unknown;
}

function esSobre(x: unknown): x is Sobre {
  return !!x && typeof x === "object" && "v" in x && "datos" in x && typeof (x as Sobre).v === "number";
}

function almacenamientoPorDefecto(): AlmacenamientoBasico | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    // Safari en modo privado o cookies bloqueadas
    return null;
  }
}

export function crearAlmacen<T>(op: OpcionesAlmacen<T>): Almacen<T> {
  const backend = op.almacenamiento ?? almacenamientoPorDefecto;
  const oyentes = new Set<() => void>();
  const defectoServidor = op.defecto();
  let cacheRaw: string | null | undefined;
  let cacheValor: T = defectoServidor;
  /** Valor en memoria si no hay localStorage disponible. */
  let memoria: T | null = null;

  function decodificar(raw: string | null): T {
    if (raw === null) return op.defecto();
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return op.defecto();
    }
    const version = esSobre(parsed) ? parsed.v : 0;
    const datos = esSobre(parsed) ? parsed.datos : parsed;
    if (version === op.version) return op.normalizar ? op.normalizar(datos) : (datos as T);
    if (op.migrar) {
      try {
        const migrado = op.migrar(datos, version);
        if (migrado !== null) {
          const final = op.normalizar ? op.normalizar(migrado) : migrado;
          // persistir la migración
          escribir(final);
          return final;
        }
      } catch {
        /* datos corruptos ⇒ defecto */
      }
    }
    return op.defecto();
  }

  function escribir(valor: T): string {
    const raw = JSON.stringify({ v: op.version, datos: valor } satisfies Sobre);
    const s = backend();
    if (s) {
      try {
        s.setItem(op.clave, raw);
      } catch {
        // cuota llena o almacenamiento bloqueado: mantenemos en memoria
        memoria = valor;
      }
    } else {
      memoria = valor;
    }
    return raw;
  }

  function leer(): T {
    if (memoria !== null) return memoria;
    const s = backend();
    if (!s) return cacheValor;
    let raw: string | null;
    try {
      raw = s.getItem(op.clave);
    } catch {
      return cacheValor;
    }
    if (raw === cacheRaw) return cacheValor;
    cacheValor = decodificar(raw);
    // tras una migración el raw en disco cambia: releerlo para que la caché sea estable
    try {
      cacheRaw = s.getItem(op.clave);
    } catch {
      cacheRaw = raw;
    }
    return cacheValor;
  }

  function notificar() {
    for (const cb of oyentes) cb();
  }

  function guardar(valor: T | ((previo: T) => T)) {
    const previo = leer();
    const nuevo = typeof valor === "function" ? (valor as (p: T) => T)(previo) : valor;
    const final = op.normalizar ? op.normalizar(nuevo) : nuevo;
    const raw = escribir(final);
    cacheRaw = raw;
    cacheValor = final;
    notificar();
  }

  function restablecer() {
    const s = backend();
    try {
      s?.removeItem(op.clave);
    } catch {
      /* ignorar */
    }
    memoria = null;
    cacheRaw = undefined;
    cacheValor = op.defecto();
    notificar();
  }

  function alEventoStorage(e: Event) {
    const clave = (e as StorageEvent).key;
    if (clave === op.clave || clave === null) {
      cacheRaw = undefined; // forzar relectura
      notificar();
    }
  }

  function suscribir(cb: () => void) {
    oyentes.add(cb);
    if (oyentes.size === 1 && typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("storage", alEventoStorage);
    }
    return () => {
      oyentes.delete(cb);
      if (oyentes.size === 0 && typeof window !== "undefined" && typeof window.removeEventListener === "function") {
        window.removeEventListener("storage", alEventoStorage);
      }
    };
  }

  return {
    clave: op.clave,
    version: op.version,
    leer,
    leerServidor: () => defectoServidor,
    guardar,
    restablecer,
    suscribir,
  };
}

/** Almacenamiento en memoria (tests / navegadores sin localStorage). */
export class AlmacenamientoMemoria implements AlmacenamientoBasico {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? (this.m.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

/** UUID v4 (crypto.randomUUID no existe fuera de contextos seguros). */
export function nuevoUUID(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
