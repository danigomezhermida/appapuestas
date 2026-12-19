/**
 * Badge de once de la tarjeta de Tendencias (DISENO §3.2):
 *  · Once oficial — titular en el once oficial.
 *  · Previsto     — titular en el once previsto.
 *  · Duda         — suplente en el once previsto, o fuera del once previsto siendo titular habitual.
 *  · Suplente     — suplente en el once oficial.
 */
import type { VarianteBadge } from "@/components/ui";
import type { TipoOnce } from "@/lib/types";
import type { Titularidad } from "@/lib/tendencias";

export interface BadgeOnce {
  variante: VarianteBadge;
  texto: string;
  title: string;
}

/** Titular en ≥ 60 % de los partidos de la muestra (mínimo 3): «habitual». */
export function esTitularHabitual(titularidades: number | null, partidos: number): boolean {
  return titularidades !== null && partidos >= 3 && titularidades / partidos >= 0.6;
}

export function badgeOnce(titularidad: Titularidad, tipoOnce: TipoOnce, habitual: boolean): BadgeOnce {
  if (titularidad === "oficial") return { variante: "oficial", texto: "Once oficial", title: "Titular en el once oficial" };
  if (titularidad === "previsto") return { variante: "previsto", texto: "Previsto", title: "Titular en el once previsto (puede cambiar)" };
  if (titularidad === "suplente") {
    return tipoOnce === "oficial"
      ? { variante: "suplente", texto: "Suplente", title: "Suplente en el once oficial" }
      : { variante: "duda", texto: "Duda", title: "Suplente en el once previsto" };
  }
  // No aparece en el once del partido.
  if (tipoOnce === "previsto") {
    return habitual
      ? { variante: "duda", texto: "Duda", title: "Fuera del once previsto siendo titular habitual" }
      : { variante: "suplente", texto: "No previsto", title: "Fuera del once previsto" };
  }
  if (tipoOnce === "oficial") return { variante: "suplente", texto: "Fuera del once", title: "No figura en el once oficial" };
  return { variante: "neutral", texto: "Sin once", title: "Once aún no disponible" };
}
