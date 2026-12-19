/**
 * Panel del gráfico principal (jugador y equipo, DISENO §3.3):
 *   título + chip de muestra · controles de línea (Más/Menos + − 1,5 +) en la cabecera ·
 *   hit rate héroe + datos · filtros pegados al gráfico (una fila, carril en móvil) ·
 *   gráfico · resumen textual · leyenda y tabla accesible.
 */
import type { ReactNode } from "react";
import { Panel } from "@/components/ui";
import { cx } from "@/components/ui/basicos";

export function ChipMuestra({ children, aviso = false, title }: { children: ReactNode; aviso?: boolean; title?: string }) {
  return (
    <span
      title={title}
      className={cx(
        "inline-flex h-6 max-w-full items-center gap-1.5 truncate rounded-full px-2.5 text-[12px] leading-4 font-medium",
        aviso ? "bg-warn-soft text-warn" : "text-t2 ring-1 ring-line-2 ring-inset",
      )}
    >
      {aviso ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

export function DatoGrafico({ etiqueta, valor, title }: { etiqueta: string; valor: ReactNode; title?: string }) {
  return (
    <div className="min-w-0 text-right" title={title}>
      <dt className="text-label text-t3">{etiqueta}</dt>
      <dd className="mt-1 text-data-md text-t1">{valor}</dd>
    </div>
  );
}

export function PanelGrafico({
  titulo,
  muestra,
  controles,
  hero,
  datos,
  filtros,
  avisoFiltros,
  grafico,
  resumen,
  pie,
  className,
  descripcionId,
}: {
  titulo: ReactNode;
  /** Chip(s) de muestra bajo el título. */
  muestra: ReactNode;
  /** Más/Menos + stepper. */
  controles: ReactNode;
  /** Hit rate héroe. */
  hero: ReactNode;
  /** <DatoGrafico>… a la derecha del héroe. */
  datos: ReactNode;
  filtros: ReactNode;
  avisoFiltros?: ReactNode;
  grafico: ReactNode;
  resumen: ReactNode;
  pie: ReactNode;
  className?: string;
  descripcionId?: string;
}) {
  return (
    <Panel as="section" className={className} aria-labelledby={descripcionId ? `${descripcionId}-titulo` : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 id={descripcionId ? `${descripcionId}-titulo` : undefined} className="text-heading text-t1">
            {titulo}
          </h2>
          <div className="mt-1.5 flex flex-wrap gap-1.5">{muestra}</div>
        </div>
        <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">{controles}</div>
      </div>

      <div className="mt-5 flex items-end justify-between gap-4">
        <div className="min-w-0">{hero}</div>
        <dl className="grid grid-flow-col gap-4 sm:gap-6">{datos}</dl>
      </div>

      <div className="carril mascara-carril-fin relative -mx-4 mt-5 flex scroll-px-4 items-center gap-2 px-4 py-1 lg:-mx-5 lg:scroll-px-5 lg:py-0 lg:flex-wrap lg:overflow-visible lg:px-5 lg:[mask-image:none]">{filtros}</div>
      {avisoFiltros ? <div className="mt-2">{avisoFiltros}</div> : null}

      <div className="mt-4">{grafico}</div>

      <div className="mt-4 space-y-3 border-t border-line pt-3">
        <p className="text-small text-t2">{resumen}</p>
        {pie}
      </div>
    </Panel>
  );
}
