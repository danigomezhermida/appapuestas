"use client";

/**
 * Chip de filtro (DISENO §1.5): 36 px móvil / 32 px PC, borde line-2; activo = pos-soft + borde pos.
 * `CarrilChips` es un grupo exclusivo (radiogroup) en carril horizontal con scroll snap y máscara
 * de borde en móvil; en PC hace wrap.
 *
 *   <Chip activo={soloTit} onClick={…}>Solo titulares</Chip>
 *   <Chip desplegable contador={2} onClick={abrirHoja}>Filtros</Chip>
 *   <Chip href="/tendencias?r=hoy" activo>Hoy</Chip>
 */
import Link from "next/link";
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { claseChip } from "./clasesChip";
import { cx } from "./cx";
import { IconoChevronAbajo } from "./Iconos";
import { useTecladoRadio, type OpcionSegmented } from "./Segmented";

export { claseChip };

export interface PropsChip extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  children: ReactNode;
  activo?: boolean;
  /** Muestra ▾ (abre un menú u hoja). */
  desplegable?: boolean;
  /** Número pequeño a la derecha (p. ej. filtros activos). */
  contador?: number;
  icono?: ReactNode;
  tamano?: "sm" | "md";
  /** Como enlace (filtros por URL). */
  href?: string;
}

export function Chip({ children, activo = false, desplegable = false, contador, icono, tamano = "md", href, className, ...rest }: PropsChip) {
  const contenido = (
    <>
      {icono}
      {children}
      {contador ? (
        <span data-num className={cx("rounded-full px-1.5 text-[11px] leading-4 font-semibold", activo ? "bg-pos text-on-cta" : "bg-s3 text-t1")}>
          {contador}
        </span>
      ) : null}
      {desplegable ? <IconoChevronAbajo aria-hidden="true" className="-mr-1 size-3.5! opacity-70" /> : null}
    </>
  );
  if (href) {
    return (
      <Link href={href} aria-current={activo ? "true" : undefined} className={cx(claseChip(activo, tamano), className)}>
        {contenido}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={desplegable ? undefined : activo}
      aria-haspopup={desplegable ? "dialog" : undefined}
      className={cx(claseChip(activo, tamano), className)}
      {...rest}
    >
      {contenido}
    </button>
  );
}

export interface PropsCarrilChips<T extends string> {
  etiqueta: string;
  opciones: readonly OpcionSegmented<T>[];
  valor: T;
  onCambio: (v: T) => void;
  tamano?: "sm" | "md";
  mostrarEtiqueta?: boolean;
  /** En PC también en una sola fila desplazable (por defecto hace wrap). */
  siempreCarril?: boolean;
  className?: string;
}

/** Opciones exclusivas como chips en carril horizontal (pestañas de mercado, rangos…). */
export function CarrilChips<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
  tamano = "md",
  mostrarEtiqueta = false,
  siempreCarril = false,
  className,
}: PropsCarrilChips<T>) {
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
          "carril mascara-carril-fin -mx-4 flex scroll-px-4 gap-1.5 px-4 py-1 lg:scroll-px-0 lg:py-0.5",
          siempreCarril ? "lg:mx-0 lg:pr-6 lg:pl-0" : "lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:[mask-image:none]",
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
              className={cx(claseChip(activo, tamano), "focus-visible:outline-offset-[-2px] disabled:opacity-40")}
            >
              {o.etiqueta}
            </button>
          );
        })}
      </div>
    </div>
  );
}
