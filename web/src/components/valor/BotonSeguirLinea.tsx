"use client";

import Link from "next/link";
import { useState } from "react";
import { IconoSeguimiento } from "@/components/ui/Iconos";
import { cx } from "@/components/ui/basicos";
import { useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { buscarLineaPendiente, type NuevaLinea } from "@/lib/storage/lineas";

/**
 * «★ Seguir línea» de un toque (Tendencias, tabla de jugadores del partido): guarda la línea
 * en localStorage. Si ya está seguida, lo indica y enlaza a Seguimiento.
 * `compacto`: sólo la estrella (tablas), con la descripción en aria-label/title.
 */
export function BotonSeguirLinea({
  linea,
  className,
  compacto = false,
  descripcion,
}: {
  linea: NuevaLinea;
  className?: string;
  compacto?: boolean;
  /** Texto accesible de la línea (modo compacto). */
  descripcion?: string;
}) {
  const { lineas, agregar } = useLineasSeguidas();
  const hidratado = useHidratado();
  const [error, setError] = useState<string | null>(null);
  const [recien, setRecien] = useState(false);
  const existente = hidratado ? buscarLineaPendiente(lineas, linea) : null;

  function seguir() {
    setError(null);
    try {
      agregar(linea);
      setRecien(true);
    } catch (e) {
      setError((e as Error).message || "No se pudo guardar la línea.");
    }
  }

  if (compacto) {
    const txt = descripcion ?? linea.contexto?.titulo ?? "esta línea";
    return (
      <span className={cx("inline-flex", className)}>
        {existente ? (
          <Link
            href="/seguimiento"
            aria-label={`Ya sigues ${txt}. Ver en Seguimiento`}
            title="Siguiendo · ver en Seguimiento"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex size-10 lg:size-8 items-center justify-center rounded-lg border border-acento/40 bg-acento-suave text-acento transition-colors hover:bg-acento/20"
          >
            <IconoSeguimiento width={16} height={16} fill="currentColor" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              seguir();
            }}
            disabled={!hidratado}
            aria-label={`Seguir ${txt}`}
            title={error ?? "Seguir línea"}
            className={cx(
              "inline-flex size-10 lg:size-8 items-center justify-center rounded-lg border bg-superficie-2 transition-colors hover:border-acento/50 hover:text-acento disabled:opacity-60",
              error ? "border-rojo/60 text-rojo" : "border-borde-fuerte text-texto-2",
            )}
          >
            <IconoSeguimiento width={16} height={16} />
          </button>
        )}
        <span role="status" aria-live="polite" className="sr-only">
          {error ? error : recien && existente ? "Añadida a Seguimiento" : ""}
        </span>
      </span>
    );
  }

  return (
    <div className={cx("flex min-w-0 items-center gap-2", className)}>
      {existente ? (
        <Link
          href="/seguimiento"
          className="inline-flex h-10 lg:h-8 items-center gap-1.5 rounded-lg border border-acento/40 bg-acento-suave px-2.5 text-xs font-semibold text-acento transition-colors hover:bg-acento/20"
          title="Ya sigues esta línea. Ver en Seguimiento"
        >
          <IconoSeguimiento width={14} height={14} fill="currentColor" />
          Siguiendo
        </Link>
      ) : (
        <button
          type="button"
          onClick={seguir}
          disabled={!hidratado}
          className="inline-flex h-10 lg:h-8 items-center gap-1.5 rounded-lg border border-borde-fuerte bg-superficie-2 px-2.5 text-xs font-semibold text-texto transition-colors hover:border-acento/50 hover:text-acento disabled:opacity-60"
        >
          <IconoSeguimiento width={14} height={14} />
          Seguir línea
        </button>
      )}
      <span role="status" aria-live="polite" className="min-w-0 truncate text-xs">
        {error ? <span className="text-rojo">{error}</span> : recien && existente ? <span className="text-acento">Añadida a Seguimiento</span> : null}
      </span>
    </div>
  );
}
