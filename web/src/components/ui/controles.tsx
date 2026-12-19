"use client";

/**
 * Controles accesibles reutilizables: grupo segmentado (radiogroup con flechas),
 * stepper de línea (− 0,5 +), interruptor y selector nativo.
 */
import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { formatNumeroCompacto } from "@/lib/format";
import { cx } from "./basicos";

export interface OpcionSegmentada<T extends string> {
  clave: T;
  etiqueta: ReactNode;
  title?: string;
}

/**
 * Grupo de opciones exclusivas (role="radiogroup"): Tab entra en la opción activa,
 * ←/→ (o ↑/↓), Inicio y Fin cambian la selección.
 */
export function Segmentado<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
  tamano = "md",
  desplazable = false,
  ocultarEtiqueta = true,
  className,
}: {
  etiqueta: string;
  opciones: readonly OpcionSegmentada<T>[];
  valor: T;
  onCambio: (v: T) => void;
  tamano?: "sm" | "md";
  /** Fila con scroll horizontal (pestañas de mercado en móvil). */
  desplazable?: boolean;
  ocultarEtiqueta?: boolean;
  className?: string;
}) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = Math.max(
    0,
    opciones.findIndex((o) => o.clave === valor),
  );

  function mover(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    let j: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % opciones.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + opciones.length) % opciones.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = opciones.length - 1;
    if (j === null) return;
    e.preventDefault();
    onCambio(opciones[j].clave);
    refs.current[j]?.focus();
  }

  return (
    <div className={cx("min-w-0", className)}>
      <span id={id} className={ocultarEtiqueta ? "sr-only" : "mb-1.5 block text-xs font-medium text-texto-3"}>
        {etiqueta}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className={cx(
          "flex gap-1",
          desplazable
            ? "-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0"
            : "w-fit max-w-full flex-wrap rounded-lg border border-borde bg-superficie p-0.5",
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
              tabIndex={activo ? 0 : -1}
              title={o.title}
              onClick={() => onCambio(o.clave)}
              onKeyDown={(e) => mover(e, i)}
              className={cx(
                // En la fila desplazable (overflow-x) el anillo exterior se recortaría: va por dentro.
                "shrink-0 whitespace-nowrap font-medium transition-colors duration-150",
                desplazable ? "focus-visible:outline-offset-[-2px]" : "focus-visible:outline-offset-0",
                tamano === "sm" ? "h-10 px-3 text-xs lg:h-7 lg:px-2.5" : "h-10 px-3 text-sm lg:h-8",
                desplazable
                  ? cx(
                      "rounded-full border",
                      activo
                        ? "border-acento/40 bg-acento-suave text-acento"
                        : "border-borde bg-superficie text-texto-2 hover:border-borde-fuerte hover:text-texto",
                    )
                  : cx("rounded-md", activo ? "bg-superficie-3 text-texto shadow-sm" : "text-texto-2 hover:text-texto"),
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

/** Stepper de línea: [−] 1,5 [+]. */
export function StepperLinea({
  valor,
  onCambio,
  etiqueta = "Línea",
  min = 0.5,
  max = 40.5,
  paso = 1,
  sufijo,
  ocultarEtiqueta = false,
}: {
  valor: number;
  onCambio: (v: number) => void;
  etiqueta?: string;
  min?: number;
  max?: number;
  paso?: number;
  sufijo?: string;
  ocultarEtiqueta?: boolean;
}) {
  const id = useId();
  const cambiar = (dir: 1 | -1) => {
    const v = Math.round((valor + dir * paso) * 2) / 2;
    onCambio(Math.min(max, Math.max(min, v)));
  };
  const txt = formatNumeroCompacto(valor, 1);
  return (
    <div className="min-w-0">
      <span id={id} className={ocultarEtiqueta ? "sr-only" : "mb-1.5 block text-xs font-medium text-texto-3"}>
        {etiqueta}
      </span>
      {/* Sin overflow-hidden: recortaría el anillo de foco de − / + (WCAG 2.4.7). */}
      <div role="group" aria-labelledby={id} className="inline-flex h-11 items-stretch rounded-lg border border-borde bg-superficie lg:h-8">
        <button
          type="button"
          onClick={() => cambiar(-1)}
          disabled={valor - paso < min - 1e-9}
          aria-label={`Bajar línea a ${formatNumeroCompacto(Math.max(min, valor - paso), 1)}`}
          className="flex w-10 items-center justify-center rounded-l-[7px] text-lg leading-none text-texto-2 transition-colors hover:bg-superficie-2 hover:text-texto disabled:cursor-not-allowed disabled:opacity-40 lg:w-8"
        >
          −
        </button>
        <output
          aria-live="polite"
          className="num flex min-w-12 items-center justify-center border-x border-borde px-2 text-sm font-semibold text-texto"
        >
          {txt}
          {sufijo ? <span className="ml-1 text-xs font-normal text-texto-3">{sufijo}</span> : null}
        </output>
        <button
          type="button"
          onClick={() => cambiar(1)}
          disabled={valor + paso > max + 1e-9}
          aria-label={`Subir línea a ${formatNumeroCompacto(Math.min(max, valor + paso), 1)}`}
          className="flex w-10 items-center justify-center rounded-r-[7px] text-lg leading-none text-texto-2 transition-colors hover:bg-superficie-2 hover:text-texto disabled:cursor-not-allowed disabled:opacity-40 lg:w-8"
        >
          +
        </button>
      </div>
    </div>
  );
}

/** Interruptor accesible (role="switch"). */
export function Interruptor({
  etiqueta,
  activo,
  onCambio,
  descripcion,
}: {
  etiqueta: string;
  activo: boolean;
  onCambio: (v: boolean) => void;
  descripcion?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      title={descripcion}
      onClick={() => onCambio(!activo)}
      className="inline-flex h-10 items-center gap-2 rounded-lg border border-borde bg-superficie px-2.5 text-sm font-medium text-texto-2 transition-colors hover:border-borde-fuerte hover:text-texto lg:h-8"
    >
      <span
        aria-hidden="true"
        className={cx(
          "relative inline-block h-4 w-7 rounded-full transition-colors duration-150",
          activo ? "bg-acento" : "bg-superficie-3 ring-1 ring-inset ring-borde-fuerte",
        )}
      >
        <span
          className={cx(
            // Anclado a la izquierda del carril (28 px): apagado a la izquierda, encendido a la derecha
            // (28 − 12 − 2·2 = 12 px = translate-x-3).
            "absolute top-0.5 left-0.5 size-3 rounded-full bg-white shadow transition-transform duration-150",
            activo ? "translate-x-3" : "translate-x-0",
          )}
        />
      </span>
      <span className={activo ? "text-texto" : undefined}>{etiqueta}</span>
    </button>
  );
}

/** Selector nativo con estilo de la app. */
export function Selector({
  etiqueta,
  valor,
  onCambio,
  opciones,
  ocultarEtiqueta = false,
  className,
}: {
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
  opciones: { valor: string; etiqueta: string }[];
  ocultarEtiqueta?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={id} className={ocultarEtiqueta ? "sr-only" : "mb-1.5 block text-xs font-medium text-texto-3"}>
        {etiqueta}
      </label>
      <select
        id={id}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        className="h-10 w-full min-w-0 rounded-lg border border-borde bg-superficie px-2 text-base text-texto [color-scheme:dark] hover:border-borde-fuerte lg:h-8 lg:text-sm"
      >
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta}
          </option>
        ))}
      </select>
    </div>
  );
}
