"use client";

/**
 * Pestañas accesibles (tablist con flechas, Inicio y Fin). La pestaña activa se refleja en la
 * URL (`?tab=`) con history.replaceState, sin ida y vuelta al servidor. Los paneles se montan
 * la primera vez que se visitan y se conservan (no pierden su estado al cambiar de pestaña).
 */
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./basicos";

export interface Pestana {
  clave: string;
  etiqueta: ReactNode;
  contenido: ReactNode;
}

export function Pestanas({
  pestanas,
  inicial,
  parametro = "tab",
  etiqueta,
}: {
  pestanas: Pestana[];
  inicial?: string | null;
  parametro?: string;
  etiqueta: string;
}) {
  const uid = useId();
  const primera = pestanas[0]?.clave ?? "";
  const [activa, setActiva] = useState(pestanas.some((p) => p.clave === inicial) ? (inicial as string) : primera);
  const [visitadas, setVisitadas] = useState<Set<string>>(() => new Set([activa]));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function elegir(clave: string) {
    setActiva(clave);
    setVisitadas((v) => (v.has(clave) ? v : new Set(v).add(clave)));
    const url = new URL(window.location.href);
    if (clave === primera) url.searchParams.delete(parametro);
    else url.searchParams.set(parametro, clave);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function teclado(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    let j: number | null = null;
    if (e.key === "ArrowRight") j = (i + 1) % pestanas.length;
    else if (e.key === "ArrowLeft") j = (i - 1 + pestanas.length) % pestanas.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = pestanas.length - 1;
    if (j === null) return;
    e.preventDefault();
    elegir(pestanas[j].clave);
    refs.current[j]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={etiqueta}
        className="-mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-borde px-4 [scrollbar-width:none] lg:mx-0 lg:px-0"
      >
        {pestanas.map((p, i) => {
          const sel = p.clave === activa;
          return (
            <button
              key={p.clave}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`${uid}-tab-${p.clave}`}
              type="button"
              role="tab"
              aria-selected={sel}
              aria-controls={`${uid}-panel-${p.clave}`}
              tabIndex={sel ? 0 : -1}
              onClick={() => elegir(p.clave)}
              onKeyDown={(e) => teclado(e, i)}
              className={cx(
                "relative h-11 shrink-0 px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-offset-[-2px]",
                sel ? "text-texto" : "text-texto-2 hover:text-texto",
              )}
            >
              {p.etiqueta}
              <span
                aria-hidden="true"
                className={cx("absolute inset-x-2 bottom-0 h-0.5 rounded-full transition-colors", sel ? "bg-acento" : "bg-transparent")}
              />
            </button>
          );
        })}
      </div>
      {pestanas.map((p) =>
        visitadas.has(p.clave) ? (
          <div
            key={p.clave}
            id={`${uid}-panel-${p.clave}`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${p.clave}`}
            hidden={p.clave !== activa}
            tabIndex={0}
            className="focus-visible:outline-offset-4"
          >
            {p.contenido}
          </div>
        ) : null,
      )}
    </div>
  );
}
