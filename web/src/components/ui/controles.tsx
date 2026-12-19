"use client";

/**
 * Controles heredados (nombres y props estables): Segmentado, StepperLinea, Interruptor y Selector.
 * Por dentro usan las primitivas nuevas (Segmented, CarrilChips, Stepper, Switch).
 * Para código nuevo, importa directamente desde `@/components/ui`.
 */
import { useId, type ReactNode } from "react";
import { formatNumeroCompacto } from "@/lib/format";
import { CarrilChips } from "./Chip";
import { cx } from "./cx";
import { IconoChevronAbajo } from "./Iconos";
import { Segmented } from "./Segmented";
import { Stepper } from "./Stepper";
import { Switch } from "./Switch";

export interface OpcionSegmentada<T extends string> {
  clave: T;
  etiqueta: ReactNode;
  title?: string;
}

/**
 * Grupo de opciones exclusivas (role="radiogroup"). `desplazable` lo pinta como carril de chips
 * (pestañas de mercado en móvil); si no, como Segmented.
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
  if (desplazable) {
    return (
      <CarrilChips
        etiqueta={etiqueta}
        opciones={opciones}
        valor={valor}
        onCambio={onCambio}
        tamano={tamano}
        mostrarEtiqueta={!ocultarEtiqueta}
        className={className}
      />
    );
  }
  return (
    <Segmented
      etiqueta={etiqueta}
      opciones={opciones}
      valor={valor}
      onCambio={onCambio}
      tamano={tamano}
      mostrarEtiqueta={!ocultarEtiqueta}
      className={className}
    />
  );
}

/** Stepper de línea: [−] 1,5 [+] (mantener pulsado repite; ↑/↓ con foco). */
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
  return (
    <Stepper
      valor={valor}
      onCambio={onCambio}
      etiqueta={etiqueta}
      mostrarEtiqueta={!ocultarEtiqueta}
      min={min}
      max={max}
      paso={paso}
      sufijo={sufijo}
      formato={(v) => formatNumeroCompacto(v, 1)}
    />
  );
}

/** Interruptor accesible (role="switch") con aspecto de chip para barras de filtros. */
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
  return <Switch etiqueta={etiqueta} activo={activo} onCambio={onCambio} descripcion={descripcion} variante="chip" />;
}

/** Selector nativo con estilo de la app (chip con ▾). */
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
      <label htmlFor={id} className={ocultarEtiqueta ? "sr-only" : "mb-1.5 block text-label text-t3"}>
        {etiqueta}
      </label>
      <div className="relative">
        <select
          id={id}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          className="h-11 w-full min-w-0 appearance-none rounded-ctl border border-line-2 bg-s1 pr-8 pl-3 text-base text-t1 shadow-xs transition-colors hover:border-t3 lg:h-8 lg:text-small"
        >
          {opciones.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.etiqueta}
            </option>
          ))}
        </select>
        <IconoChevronAbajo aria-hidden="true" width={14} height={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-t3" />
      </div>
    </div>
  );
}
