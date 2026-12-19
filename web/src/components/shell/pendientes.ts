"use client";

/** Nº de líneas seguidas pendientes cuyo partido es hoy (Madrid): contador de «Seguimiento». */
import { useMemo } from "react";
import { fechaMadrid } from "@/lib/fechas";
import { useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";

export function usePendientesHoy(): number {
  const hidratado = useHidratado();
  const { lineas } = useLineasSeguidas();
  return useMemo(() => {
    if (!hidratado) return 0;
    const hoy = fechaMadrid(new Date());
    return lineas.filter((l) => l.estado === "pendiente" && l.contexto?.fecha_utc && fechaMadrid(l.contexto.fecha_utc) === hoy).length;
  }, [hidratado, lineas]);
}
