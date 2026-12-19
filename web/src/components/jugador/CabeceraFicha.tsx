"use client";

/**
 * Cabecera de ficha (jugador y equipo, DISENO §3.3): visual · nombre (`title` móvil / `display`
 * PC) · metadatos | próximo partido (rival, L/V, fecha) + badge de once.
 * En móvil, al desplazar, queda una versión compacta fija de 56 px bajo la cabecera de la app.
 * También registra la ficha en «Recientes» de la Command Bar.
 */
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { registrarReciente, type Reciente } from "@/components/shell/comandos/estado";
import { cx, Escudo } from "@/components/ui/basicos";
import { IconoChevron } from "@/components/ui/Iconos";
import { formatFechaHora } from "@/lib/format";

export interface ProximoCabecera {
  partido_id: number;
  rival: { id: number; nombre: string; nombre_corto?: string | null; escudo_url: string | null };
  es_local: boolean;
  fecha_utc: string;
  jornada: number | null;
  /** Badge de once (Once oficial / Previsto / Duda / Suplente) o null. */
  badge?: ReactNode;
}

function fechaCorta(iso: string) {
  const t = formatFechaHora(iso);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function CabeceraFicha({
  visual,
  visualCompacto,
  nombre,
  meta,
  proximo,
  reciente,
}: {
  visual: ReactNode;
  visualCompacto: ReactNode;
  nombre: string;
  /** Línea de metadatos (club · posición · dorsal · liga). */
  meta: ReactNode;
  proximo: ProximoCabecera | null;
  reciente?: Reciente;
}) {
  const ref = useRef<HTMLElement>(null);
  const [compacta, setCompacta] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setCompacta(!e.isIntersecting && e.boundingClientRect.top < 0), {
      rootMargin: "-52px 0px 0px 0px",
      threshold: 0,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const claveReciente = reciente?.clave;
  useEffect(() => {
    if (reciente) registrarReciente(reciente);
    // Sólo al abrir la ficha.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveReciente]);

  return (
    <>
      <header ref={ref} className="mb-5 flex flex-col gap-4 lg:mb-6 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
        <div className="flex min-w-0 items-center gap-3.5 lg:gap-4">
          {visual}
          <div className="min-w-0">
            <h1 className="truncate text-title text-t1 lg:text-display">{nombre}</h1>
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-small text-t2">{meta}</div>
          </div>
        </div>
        {proximo ? (
          <Link
            href={`/partido/${proximo.partido_id}`}
            className="group flex min-w-0 items-center gap-3 rounded-panel border border-line bg-s1 px-3.5 py-2.5 shadow-xs transition-colors duration-120 hover:border-line-2 hover:bg-s2 lg:w-[360px] lg:shrink-0"
          >
            <div className="min-w-0 flex-1">
              <p className="text-label text-t3">Próximo partido</p>
              <p className="mt-1 flex min-w-0 items-center gap-1.5 text-body font-medium text-t1">
                <Escudo nombre={proximo.rival.nombre} id={proximo.rival.id} url={proximo.rival.escudo_url} size={18} />
                <span className="truncate">
                  {proximo.es_local ? "vs" : "en"} {proximo.rival.nombre}
                </span>
                <span className="shrink-0 rounded-[4px] bg-s3 px-1 text-[11px] leading-4 font-semibold text-t2">{proximo.es_local ? "L" : "V"}</span>
              </p>
              <p className="mt-0.5 text-small text-t3 tabular-nums">
                {fechaCorta(proximo.fecha_utc)}
                {proximo.jornada ? ` · J${proximo.jornada}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {proximo.badge}
              <IconoChevron width={16} height={16} className="text-t3 transition-colors group-hover:text-t1" aria-hidden="true" />
            </div>
          </Link>
        ) : (
          <p className="rounded-panel border border-dashed border-line-2 px-3.5 py-3 text-small text-t3 lg:w-[360px]">Sin próximo partido programado.</p>
        )}
      </header>

      {/* Versión compacta fija (móvil) */}
      <div
        aria-hidden="true"
        inert
        className={cx(
          "fixed inset-x-0 top-[var(--alto-cabecera)] z-20 border-b border-line bg-bg transition-[transform,opacity] duration-180 ease-fv lg:hidden",
          compacta ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-1 opacity-0",
        )}
      >
        <div className="flex h-14 items-center gap-2.5 px-4">
          {visualCompacto}
          <p className="min-w-0 flex-1 truncate text-heading text-t1">{nombre}</p>
          {proximo ? (
            <span className="flex shrink-0 items-center gap-1.5 text-small text-t2">
              <Escudo nombre={proximo.rival.nombre} id={proximo.rival.id} url={proximo.rival.escudo_url} size={16} />
              <span className="tabular-nums">{proximo.es_local ? "L" : "V"}</span>
              {proximo.badge}
            </span>
          ) : null}
        </div>
      </div>
    </>
  );
}
