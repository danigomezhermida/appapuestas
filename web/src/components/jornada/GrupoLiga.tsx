/**
 * Grupo de una liga en la Jornada: cabecera pegajosa y plegable (marca + nombre + nº de
 * partidos, y las etiquetas de las columnas de vista previa alineadas con las filas).
 * <details> nativo: se pliega sin JavaScript y es accesible por teclado.
 */
import type { ReactNode } from "react";
import { cx } from "@/components/ui";
import { IconoChevronAbajo } from "@/components/ui/Iconos";
import type { Liga } from "@/lib/types";
import { COLUMNAS_PREVIA, inicialesLiga } from "./util";

/** Marca neutra de la liga (no hay logos): monograma en s3. */
export function MarcaLiga({ nombre, className }: { nombre: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-s3 text-[9px] leading-none font-semibold tracking-[0.02em] text-t2 ring-1 ring-line-2 ring-inset",
        className,
      )}
    >
      {inicialesLiga(nombre)}
    </span>
  );
}

const REJILLA_CABECERA =
  "grid grid-cols-[minmax(0,1fr)_repeat(3,2.5rem)] gap-x-1.5 sm:grid-cols-[minmax(0,1fr)_repeat(3,4rem)_1rem] sm:gap-x-3";

const CORTA_MOVIL: Record<string, string> = { goles: "Goles", corners: "Córn.", tarjetas: "Tarj." };

export function GrupoLiga({ liga, n, children }: { liga: Pick<Liga, "id" | "nombre" | "pais">; n: number; children: ReactNode }) {
  return (
    <details
      open
      id={`liga-${liga.id}`}
      className="group/liga -mx-4 scroll-mt-[calc(var(--alto-cabecera)+8px)] border-y border-line bg-s1 sm:mx-0 sm:overflow-clip sm:rounded-panel sm:border sm:shadow-xs lg:scroll-mt-6"
    >
      <summary
        className={cx(
          REJILLA_CABECERA,
          // Pegajosa bajo la cabecera móvil (52 px) y arriba del todo en PC.
          "sticky top-[var(--alto-cabecera)] z-10 h-11 cursor-pointer list-none items-center border-line bg-s2 px-4 select-none group-open/liga:border-b lg:top-0 lg:h-10 [&::-webkit-details-marker]:hidden",
          "transition-colors duration-120 hover:bg-s3 focus-visible:outline-offset-[-2px]",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <MarcaLiga nombre={liga.nombre} />
          <h2 className="truncate text-heading text-t1">{liga.nombre}</h2>
          <span className="hidden truncate text-small text-t3 sm:inline">{liga.pais}</span>
          <span data-num className="shrink-0 rounded-full bg-s3 px-1.5 text-[11px] leading-4 font-semibold text-t2" title={`${n} ${n === 1 ? "partido" : "partidos"}`}>
            {n}
            <span className="sr-only"> {n === 1 ? "partido" : "partidos"}</span>
          </span>
          <IconoChevronAbajo
            aria-hidden="true"
            width={16}
            height={16}
            className="shrink-0 text-t3 transition-transform duration-180 -rotate-90 group-open/liga:rotate-0 sm:hidden"
          />
        </span>
        {COLUMNAS_PREVIA.map((c) => (
          <span key={c.clave} title={`${c.larga} (local en casa · visitante fuera)`} className="text-right text-label whitespace-nowrap text-t3 invisible group-open/liga:visible">
            <span className="sm:hidden">{CORTA_MOVIL[c.clave]}</span>
            <span className="hidden sm:inline">{c.corta}</span>
          </span>
        ))}
        <IconoChevronAbajo
          aria-hidden="true"
          width={16}
          height={16}
          className="hidden justify-self-end text-t3 transition-transform duration-180 -rotate-90 group-open/liga:rotate-0 sm:block"
        />
      </summary>
      <ul className="divide-y divide-line">{children}</ul>
    </details>
  );
}
