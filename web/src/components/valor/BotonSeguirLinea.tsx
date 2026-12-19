"use client";

import Link from "next/link";
import { useState } from "react";
import { cx } from "@/components/ui/basicos";
import { IconoSeguimiento } from "@/components/ui/Iconos";
import { useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { buscarLineaPendiente, type NuevaLinea } from "@/lib/storage/lineas";
import type { PartidoCalculadora } from "./CalculadoraValor";
import { HojaGuardarLinea } from "./HojaGuardarLinea";

/**
 * «★ Seguir línea» (Tendencias, tabla de jugadores del partido, fichas): abre la hoja única de
 * guardado (modo, cuota opcional, stake, nota) y confirma con un toast. Si la línea ya está
 * seguida, lo indica y enlaza a Seguimiento.
 * `compacto`: sólo la estrella (tablas), con la descripción en aria-label/title.
 */
export function BotonSeguirLinea({
  linea,
  className,
  compacto = false,
  descripcion,
  partido,
  etiquetaLinea,
}: {
  linea: NuevaLinea;
  className?: string;
  compacto?: boolean;
  /** Texto accesible de la línea (modo compacto). */
  descripcion?: string;
  /** Partido para el modo «Partido próximo». Por defecto se deduce de `linea` (partido_id + contexto). */
  partido?: PartidoCalculadora | null;
  /** «Remates · Más de 1,5» para la cabecera de la hoja. */
  etiquetaLinea?: string;
}) {
  const { lineas } = useLineasSeguidas();
  const hidratado = useHidratado();
  const [hoja, setHoja] = useState({ abierta: false, n: 0 });
  const existente = hidratado ? buscarLineaPendiente(lineas, linea) : null;

  const partidoHoja: PartidoCalculadora | null =
    partido !== undefined
      ? partido
      : linea.modo === "partido" && linea.partido_id
        ? {
            id: linea.partido_id,
            titulo: linea.contexto?.subtitulo ?? "Próximo partido",
            fecha_utc: linea.contexto?.fecha_utc ?? new Date().toISOString(),
            liga_id: linea.contexto?.liga_id ?? null,
            empezado: false,
          }
        : null;

  const abrir = () => setHoja((h) => ({ abierta: true, n: h.n + 1 }));
  const txt = descripcion ?? linea.contexto?.titulo ?? "esta línea";

  const hojaEl =
    hoja.n > 0 ? (
      <HojaGuardarLinea
        key={hoja.n}
        abierta={hoja.abierta}
        onCerrar={() => setHoja((h) => ({ ...h, abierta: false }))}
        base={linea}
        partido={partidoHoja}
        etiquetaLinea={etiquetaLinea}
      />
    ) : null;

  if (compacto) {
    return (
      <span className={cx("inline-flex", className)}>
        {existente ? (
          <Link
            href="/seguimiento"
            aria-label={`Ya sigues ${txt}. Ver en Seguimiento`}
            title="Siguiendo · ver en Seguimiento"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex size-11 items-center justify-center rounded-ctl bg-pos-soft text-pos transition-colors duration-120 hover:bg-pos-soft/70 lg:size-8"
          >
            <IconoSeguimiento width={16} height={16} fill="currentColor" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              abrir();
            }}
            disabled={!hidratado}
            aria-label={`Seguir ${txt}`}
            aria-haspopup="dialog"
            title="Seguir línea"
            className="inline-flex size-11 items-center justify-center rounded-ctl border border-line-2 bg-s1 text-t2 transition-colors duration-120 hover:border-pos hover:text-pos disabled:opacity-45 lg:size-8"
          >
            <IconoSeguimiento width={16} height={16} />
          </button>
        )}
        {hojaEl}
      </span>
    );
  }

  return (
    <div className={cx("flex min-w-0 items-center gap-2", className)}>
      {existente ? (
        <Link
          href="/seguimiento"
          className="inline-flex h-9 items-center gap-1.5 rounded-ctl bg-pos-soft px-3 text-small font-semibold text-pos transition-colors duration-120 hover:bg-pos-soft/70 lg:h-8"
          title="Ya sigues esta línea. Ver en Seguimiento"
        >
          <IconoSeguimiento width={15} height={15} fill="currentColor" />
          Siguiendo
        </Link>
      ) : (
        <button
          type="button"
          onClick={abrir}
          disabled={!hidratado}
          aria-haspopup="dialog"
          className="inline-flex h-9 items-center gap-1.5 rounded-ctl border border-line-2 bg-s1 px-3 text-small font-semibold text-t1 transition-colors duration-120 hover:border-pos hover:text-pos disabled:opacity-45 lg:h-8"
        >
          <IconoSeguimiento width={15} height={15} />
          Seguir línea
        </button>
      )}
      {hojaEl}
    </div>
  );
}
