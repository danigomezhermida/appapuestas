"use client";

/**
 * Segmented (DISENO §1.5): grupo de opciones exclusivas (role="radiogroup").
 * Contenedor s3 r-sm; opción activa s1 + borde line-2 + t1. 40 px móvil / 36 px PC.
 * Teclado: Tab entra en la activa; ←/→/↑/↓, Inicio y Fin cambian la selección.
 *
 *   <Segmented etiqueta="Vista" opciones={[{clave:"jug",etiqueta:"Jugadores"},…]} valor={v} onCambio={setV} />
 */
import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx";

export interface OpcionSegmented<T extends string> {
  clave: T;
  etiqueta: ReactNode;
  title?: string;
  /** Etiqueta accesible si `etiqueta` es sólo un icono. */
  ariaLabel?: string;
  disabled?: boolean;
}

export function useTecladoRadio<T extends string>(opciones: readonly OpcionSegmented<T>[], onCambio: (v: T) => void) {
  const refs = useRef<(HTMLElement | null)[]>([]);
  function onKeyDown(e: KeyboardEvent<HTMLElement>, i: number) {
    const n = opciones.length;
    let j: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + n) % n;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = n - 1;
    if (j === null) return;
    // Salta opciones deshabilitadas.
    const dir = e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "End" ? -1 : 1;
    for (let k = 0; k < n && opciones[j]?.disabled; k++) j = (j + dir + n) % n;
    e.preventDefault();
    onCambio(opciones[j].clave);
    refs.current[j]?.focus();
  }
  return { refs, onKeyDown };
}

export interface PropsSegmented<T extends string> {
  /** Nombre accesible del grupo (visible si `mostrarEtiqueta`). */
  etiqueta: string;
  opciones: readonly OpcionSegmented<T>[];
  valor: T;
  onCambio: (v: T) => void;
  /** Alto del grupo (con su borde interior): md 40/36 px · sm 40/32 px. */
  tamano?: "sm" | "md";
  /** Ocupa todo el ancho con opciones iguales. */
  bloque?: boolean;
  mostrarEtiqueta?: boolean;
  className?: string;
}

export function Segmented<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
  tamano = "md",
  bloque = false,
  mostrarEtiqueta = false,
  className,
}: PropsSegmented<T>) {
  const id = useId();
  const { refs, onKeyDown } = useTecladoRadio(opciones, onCambio);
  const idx = Math.max(
    0,
    opciones.findIndex((o) => o.clave === valor),
  );
  return (
    <div className={cx("relative min-w-0", className)}>
      <span id={id} className={mostrarEtiqueta ? "mb-1.5 block text-label text-t3" : "sr-only"}>
        {etiqueta}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className={cx(
          // Sin wrap: si no cabe, se desplaza (un segmented partido en dos filas se lee como dos controles).
          "carril max-w-full gap-0.5 rounded-ctl bg-s3 p-0.5",
          bloque ? "flex w-full" : "inline-flex w-fit",
        )}
      >
        {opciones.map((o, i) => {
          const activo = i === idx;
          return (
            <button
              key={o.clave}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={activo}
              aria-label={o.ariaLabel}
              tabIndex={activo ? 0 : -1}
              title={o.title}
              disabled={o.disabled}
              onClick={() => onCambio(o.clave)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cx(
                "tactil inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[5px] border font-medium whitespace-nowrap transition-colors duration-120 focus-visible:outline-offset-0 disabled:opacity-40 [&_svg]:size-4",
                bloque && "flex-1",
                tamano === "sm" ? "h-9 px-2.5 text-small lg:h-7" : "h-9 px-3 text-body lg:h-8",
                activo ? "border-line-2 bg-s1 text-t1 shadow-xs" : "border-transparent text-t2 hover:text-t1",
              )}
            >
              {o.etiqueta}
            </button>
          );
        })}
      </div>
    </div>
  );
}
