"use client";

import { useSincronizarTema } from "./tema";

/** Sigue el tema del sistema (preferencia «Sistema») y los cambios hechos en otras pestañas. No pinta nada. */
export function SincronizarTema() {
  useSincronizarTema();
  return null;
}
