"use client";

import { cuotaMinimaValor } from "@/lib/engine/valor";
import { formatCuotaMinima } from "@/lib/format";
import { useBanca } from "@/lib/storage/hooks";

/** Cuota mínima rentable = max(cuota mínima, (1 + EV mínimo)/p) con los filtros de tu banca. */
export function CuotaMinima({ p, pPush = 0 }: { p: number | null; pPush?: number }) {
  const { banca } = useBanca();
  const c = p !== null ? cuotaMinimaValor(p, banca, pPush) : null;
  return <>{formatCuotaMinima(c)}</>;
}
