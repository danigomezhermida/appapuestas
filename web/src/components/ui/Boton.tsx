/**
 * Botones y atajos de teclado. `claseBoton()` da las clases para usarlas en <Link>.
 *
 *   <Boton variante="primario" icono={<IconoSeguimiento />}>Seguir línea</Boton>
 *   <Link href="/seguimiento" className={claseBoton("secundario", "sm")}>Ver</Link>
 */
import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export type VarianteBoton = "primario" | "secundario" | "fantasma" | "peligro";
export type TamanoBoton = "sm" | "md" | "lg";

const VARIANTE: Record<VarianteBoton, string> = {
  primario: "bg-cta text-on-cta hover:bg-cta-hover font-semibold",
  secundario: "border border-line-2 bg-s1 text-t1 shadow-xs hover:bg-s3 font-medium",
  fantasma: "text-t2 hover:bg-s3 hover:text-t1 font-medium",
  peligro: "border border-line-2 bg-s1 text-neg hover:bg-neg-soft font-medium",
};

const TAMANO: Record<TamanoBoton, string> = {
  sm: "h-9 gap-1.5 px-3 text-small lg:h-8 [&_svg]:size-4",
  md: "h-11 gap-2 px-4 text-body lg:h-9 [&_svg]:size-4",
  lg: "h-12 gap-2 px-5 text-[15px] [&_svg]:size-5",
};

export function claseBoton(variante: VarianteBoton = "secundario", tamano: TamanoBoton = "md", bloque = false): string {
  return cx(
    "tactil inline-flex shrink-0 items-center justify-center rounded-ctl whitespace-nowrap transition-colors duration-120 select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
    VARIANTE[variante],
    TAMANO[tamano],
    bloque && "w-full",
  );
}

export interface PropsBoton extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  icono?: ReactNode;
  /** Icono a la derecha del texto. */
  iconoFin?: ReactNode;
  /** Ancho completo. */
  bloque?: boolean;
  /** Si se da, se pinta como enlace (<Link>). */
  href?: string;
}

export function Boton({ variante = "secundario", tamano = "md", icono, iconoFin, bloque = false, href, className, children, type = "button", ...rest }: PropsBoton) {
  const clases = cx(claseBoton(variante, tamano, bloque), className);
  const contenido = (
    <>
      {icono}
      {children}
      {iconoFin}
    </>
  );
  if (href) {
    return (
      <Link href={href} className={clases} aria-label={rest["aria-label"]} title={rest.title}>
        {contenido}
      </Link>
    );
  }
  return (
    <button type={type} className={clases} {...rest}>
      {contenido}
    </button>
  );
}

/** Botón cuadrado sólo con icono (requiere `etiqueta` accesible). 44 px móvil / 36 px PC. */
export function BotonIcono({
  etiqueta,
  children,
  className,
  tamano = "md",
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & { etiqueta: string; tamano?: "sm" | "md" }) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={rest.title ?? etiqueta}
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-ctl text-t2 transition-colors duration-120 hover:bg-s3 hover:text-t1 disabled:opacity-45",
        tamano === "md" ? "size-11 lg:size-9" : "size-9 lg:size-8",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Tecla o atajo (Geist Mono): <Kbd>⌘K</Kbd>. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cx(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border border-line-2 bg-s1 px-1 font-mono text-[11px] leading-none font-medium text-t3",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
