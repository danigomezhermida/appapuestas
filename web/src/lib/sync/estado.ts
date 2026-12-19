/**
 * Estado de la cuenta para la UI (store externo en memoria, compatible con useSyncExternalStore).
 */
export type FaseCuenta = "no_disponible" | "cargando" | "invitado" | "sincronizando" | "sincronizada" | "error";

export interface EstadoCuenta {
  fase: FaseCuenta;
  email: string | null;
  userId: string | null;
  ultimaSync: string | null;
  mensaje: string | null;
}

export const ESTADO_INICIAL: EstadoCuenta = { fase: "cargando", email: null, userId: null, ultimaSync: null, mensaje: null };
const ESTADO_SERVIDOR: EstadoCuenta = { ...ESTADO_INICIAL };

let estado: EstadoCuenta = ESTADO_INICIAL;
const oyentes = new Set<() => void>();

export const estadoCuenta = {
  leer: (): EstadoCuenta => estado,
  leerServidor: (): EstadoCuenta => ESTADO_SERVIDOR,
  actualizar(cambios: Partial<EstadoCuenta>) {
    estado = { ...estado, ...cambios };
    for (const cb of oyentes) cb();
  },
  suscribir(cb: () => void) {
    oyentes.add(cb);
    return () => {
      oyentes.delete(cb);
    };
  },
};

/** Acción "Detener la sincronización" (antes de borrar los datos de la cuenta). */
let accionDetener: (() => void) | null = null;
export function registrarAccionDetener(f: (() => void) | null) {
  accionDetener = f;
}
export function detenerSincronizacion(): void {
  accionDetener?.();
}

/** Acción "Sincronizar ahora" registrada por el controlador. */
let accionSincronizar: (() => Promise<void>) | null = null;
export function registrarAccionSincronizar(f: (() => Promise<void>) | null) {
  accionSincronizar = f;
}
export function sincronizarAhora(): Promise<void> {
  return accionSincronizar ? accionSincronizar() : Promise.resolve();
}
