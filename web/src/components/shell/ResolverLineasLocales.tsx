"use client";

import { useEffect } from "react";
import { almacenLineas } from "@/lib/storage/lineas";
import { idsPendientes, resolverLineasLocales, type DatosResolucion } from "@/lib/storage/resolver";

const INTERVALO_MS = 5 * 60_000;

/**
 * Resuelve en segundo plano las líneas locales pendientes cuyos partidos ya tienen
 * stats completas (mismas reglas que resolver_lineas_pendientes()). No pinta nada.
 */
export function ResolverLineasLocales() {
  useEffect(() => {
    let vivo = true;
    let ocupado = false;
    // Al desmontar se cancela la petición en curso (evita respuestas colgadas sin leer).
    const ctrl = new AbortController();

    async function resolver() {
      if (ocupado || document.visibilityState === "hidden") return;
      const { partidos, jugadores } = idsPendientes(almacenLineas.leer());
      if (!partidos.length) return;
      ocupado = true;
      try {
        const qs = new URLSearchParams({ partidos: partidos.join(","), jugadores: jugadores.join(",") });
        const res = await fetch(`/api/resolver?${qs}`, { signal: ctrl.signal });
        if (!res.ok || !vivo) return;
        const datos = (await res.json()) as DatosResolucion;
        const { resueltas } = resolverLineasLocales(almacenLineas.leer(), datos);
        if (resueltas > 0) almacenLineas.guardar((prev) => resolverLineasLocales(prev, datos).lineas);
      } catch {
        /* sin red: se reintenta más tarde */
      } finally {
        ocupado = false;
      }
    }

    void resolver();
    const t = setInterval(resolver, INTERVALO_MS);
    const vis = () => void resolver();
    document.addEventListener("visibilitychange", vis);
    const off = almacenLineas.suscribir(() => void resolver());
    return () => {
      vivo = false;
      ctrl.abort();
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
      off();
    };
  }, []);
  return null;
}
