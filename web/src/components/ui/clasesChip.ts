/**
 * Clases del chip de filtro (DISENO §1.5) en un módulo neutro (sin "use client"): se pueden
 * usar tanto en componentes de servidor (enlaces de la Jornada) como de cliente.
 */
import { cx } from "./cx";

export function claseChip(activo: boolean, tamano: "sm" | "md" = "md"): string {
  return cx(
    "tactil inline-flex shrink-0 items-center justify-center gap-1.5 rounded-ctl border font-medium whitespace-nowrap transition-colors duration-120 select-none [&_svg]:size-4",
    tamano === "md" ? "h-9 px-3 text-body lg:h-8 lg:text-small" : "h-9 px-2.5 text-small lg:h-7",
    activo ? "border-pos bg-pos-soft text-pos" : "border-line-2 bg-s1 text-t2 hover:border-t3 hover:text-t1",
  );
}
