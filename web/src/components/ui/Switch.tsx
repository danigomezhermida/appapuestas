"use client";

/**
 * Switch (DISENO §1.5): pista 36×20 s4 → pos-fill; la etiqueta es parte del control (clicable).
 * `variante="chip"` lo pinta dentro de un chip con borde (barras de filtros: «Solo titulares ●»).
 *
 *   <Switch etiqueta="Solo titulares" activo={v} onCambio={setV} />
 */
import { cx } from "./cx";

export interface PropsSwitch {
  etiqueta: string;
  activo: boolean;
  onCambio: (v: boolean) => void;
  /** Ayuda (title) y descripción accesible. */
  descripcion?: string;
  variante?: "simple" | "chip";
  /** Pista a la derecha de la etiqueta (filas de ajustes). */
  pistaAlFinal?: boolean;
  disabled?: boolean;
  className?: string;
}

export function Pista({ activo }: { activo: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors duration-180",
        activo ? "bg-pos-fill" : "bg-s4 ring-1 ring-line-2 ring-inset",
      )}
    >
      <span
        className={cx(
          "absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.25)] transition-transform duration-180 ease-fv",
          activo ? "translate-x-4" : "translate-x-0",
        )}
      />
    </span>
  );
}

export function Switch({ etiqueta, activo, onCambio, descripcion, variante = "simple", pistaAlFinal = false, disabled, className }: PropsSwitch) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      title={descripcion}
      disabled={disabled}
      onClick={() => onCambio(!activo)}
      className={cx(
        "tactil inline-flex shrink-0 items-center gap-2.5 font-medium whitespace-nowrap transition-colors duration-120 disabled:opacity-45",
        variante === "chip"
          ? cx(
              "h-9 rounded-ctl border bg-s1 px-3 text-body lg:h-8 lg:text-small",
              activo ? "border-pos text-t1" : "border-line-2 text-t2 hover:border-t3 hover:text-t1",
            )
          : cx("min-h-11 text-body lg:min-h-8", activo ? "text-t1" : "text-t2 hover:text-t1"),
        pistaAlFinal && "flex-row-reverse justify-between",
        className,
      )}
    >
      <Pista activo={activo} />
      <span>{etiqueta}</span>
    </button>
  );
}
