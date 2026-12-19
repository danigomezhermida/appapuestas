"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { BancaConfig } from "../engine/banca";
import type { Almacen } from "./almacen";
import { almacenBanca } from "./banca";
import { almacenLineas } from "./lineas";
import { almacenPreferencias, type PreferenciasUI } from "./preferencias";
import { almacenMetaSync } from "./sincronizacion";

/** Suscribe un componente a un almacén (sincronizado entre pestañas). En SSR devuelve el defecto. */
export function useAlmacen<T>(almacen: Almacen<T>): T {
  return useSyncExternalStore(almacen.suscribir, almacen.leer, almacen.leerServidor);
}

/** true sólo tras hidratar (para no pintar datos de localStorage en el HTML del servidor). */
export function useHidratado(): boolean {
  return useSyncExternalStore(
    suscribirNada,
    () => true,
    () => false,
  );
}
function suscribirNada() {
  return () => {};
}

export function useBanca() {
  const banca = useAlmacen(almacenBanca);
  const guardar = useCallback((v: BancaConfig | ((p: BancaConfig) => BancaConfig)) => guardarBancaUsuario(v), []);
  const restablecer = useCallback(() => restablecerBancaUsuario(), []);
  return { banca, guardar, restablecer };
}

export function usePreferencias() {
  const preferencias = useAlmacen(almacenPreferencias);
  const actualizar = useCallback(
    (cambios: Partial<PreferenciasUI>) => almacenPreferencias.guardar((p) => ({ ...p, ...cambios })),
    [],
  );
  const restablecer = useCallback(() => almacenPreferencias.restablecer(), []);
  return { preferencias, actualizar, restablecer };
}

export function useLineasSeguidas() {
  const lineas = useAlmacen(almacenLineas);
  return {
    lineas,
    agregar: almacenLineas.agregar,
    actualizar: almacenLineas.actualizar,
    eliminar: eliminarLineaUsuario,
    reemplazar: almacenLineas.reemplazar,
  };
}

/** Edición de la banca por el usuario: marca la hora (sincronización por última escritura) y guarda. */
export function guardarBancaUsuario(v: BancaConfig | ((p: BancaConfig) => BancaConfig)) {
  almacenMetaSync.marcarBancaEditada();
  almacenBanca.guardar(v);
}

export function restablecerBancaUsuario() {
  almacenMetaSync.marcarBancaEditada();
  almacenBanca.restablecer();
}

/** Borrado de una línea por el usuario: deja un tombstone para propagarlo a la cuenta. */
export function eliminarLineaUsuario(clientId: string) {
  almacenMetaSync.registrarBorrado(clientId);
  almacenLineas.eliminar(clientId);
}
