/**
 * Badge (DISENO §1.5): 20 px de alto, r-full, 11/14 550. Siempre con texto (nunca sólo un punto).
 *
 *   <Badge variante="oficial">Once oficial</Badge>
 *   <Badge variante="neg" punto pulso>En juego 63'</Badge>
 */
import type { ReactNode } from "react";
import { cx } from "./cx";

export type VarianteBadge = "oficial" | "previsto" | "duda" | "suplente" | "neutral" | "pos" | "warn" | "neg" | "info";

const VARIANTES: Record<VarianteBadge, string> = {
  oficial: "bg-pos-soft text-pos",
  pos: "bg-pos-soft text-pos",
  previsto: "bg-info-soft text-info",
  info: "bg-info-soft text-info",
  duda: "bg-warn-soft text-warn",
  warn: "bg-warn-soft text-warn",
  neg: "bg-neg-soft text-neg",
  suplente: "bg-s3 text-t2",
  neutral: "bg-transparent text-t2 ring-1 ring-inset ring-line-2",
};

export interface PropsBadge {
  children: ReactNode;
  variante?: VarianteBadge;
  /** Punto de estado delante del texto (mismo color). */
  punto?: boolean;
  /** El punto late (en juego). Sólo el punto anima. */
  pulso?: boolean;
  /** Icono lineal (12 px) delante del texto. */
  icono?: ReactNode;
  title?: string;
  className?: string;
}

export function Badge({ children, variante = "neutral", punto = false, pulso = false, icono, title, className }: PropsBadge) {
  return (
    <span
      title={title}
      className={cx(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] leading-[14px] font-[550] whitespace-nowrap",
        VARIANTES[variante],
        className,
      )}
    >
      {punto ? <span aria-hidden="true" className={cx("size-1.5 rounded-full bg-current", pulso && "animate-pulso")} /> : null}
      {icono ? (
        <span aria-hidden="true" className="-ml-0.5 inline-flex [&>svg]:size-3">
          {icono}
        </span>
      ) : null}
      {children}
    </span>
  );
}
