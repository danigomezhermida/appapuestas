"use client";

/**
 * Tooltip ligero: aparece al pasar el ratón o al enfocar (teclado), se cierra con Esc.
 * El contenido describe al disparador (aria-describedby). En táctil no se usa para
 * información imprescindible: ahí va un Sheet o el texto visible.
 *
 *   <Tooltip texto="Probabilidad estimada por el modelo"><button>ⓘ</button></Tooltip>
 */
import { cloneElement, isValidElement, useId, useState, type ReactElement, type ReactNode } from "react";
import { cx } from "./cx";

export interface PropsTooltip {
  texto: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  lado?: "arriba" | "abajo" | "derecha" | "izquierda";
  className?: string;
  /** Desactivado (p. ej. barra lateral desplegada: ya hay texto visible). */
  desactivado?: boolean;
}

const POS: Record<NonNullable<PropsTooltip["lado"]>, string> = {
  arriba: "bottom-full left-1/2 mb-1.5 -translate-x-1/2",
  abajo: "top-full left-1/2 mt-1.5 -translate-x-1/2",
  derecha: "left-full top-1/2 ml-2 -translate-y-1/2",
  izquierda: "right-full top-1/2 mr-2 -translate-y-1/2",
};

export function Tooltip({ texto, children, lado = "arriba", className, desactivado = false }: PropsTooltip) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  if (desactivado || !isValidElement(children)) return children;
  const hijo = cloneElement(children, { "aria-describedby": id });
  return (
    <span
      className={cx("relative inline-flex", className)}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setVisible(true);
      }}
      onPointerLeave={() => setVisible(false)}
      onFocus={(e) => {
        if ((e.target as HTMLElement).matches?.(":focus-visible")) setVisible(true);
      }}
      onBlur={() => setVisible(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setVisible(false);
      }}
    >
      {hijo}
      <span
        id={id}
        role="tooltip"
        className={cx(
          "pointer-events-none absolute z-50 w-max max-w-64 rounded-ctl border border-line-2 bg-s2 px-2 py-1 text-small text-t1 shadow-pop animate-fundido",
          POS[lado],
          visible ? "block" : "hidden",
        )}
      >
        {texto}
      </span>
    </span>
  );
}
