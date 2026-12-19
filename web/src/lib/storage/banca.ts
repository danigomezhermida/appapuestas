import { normalizarBanca, restablecerBanca, type BancaConfig } from "../engine/banca";
import { crearAlmacen, type AlmacenamientoBasico } from "./almacen";

export const CLAVE_BANCA = "futbol-valor:banca";
export const VERSION_BANCA = 1;

export function crearAlmacenBanca(almacenamiento?: () => AlmacenamientoBasico | null) {
  return crearAlmacen<BancaConfig>({
    clave: CLAVE_BANCA,
    version: VERSION_BANCA,
    defecto: restablecerBanca,
    normalizar: normalizarBanca,
    // v0: BancaConfig "a pelo" (sin sobre) o con el antiguo campo `ev_minimo_pct` en %.
    migrar: (datos) => {
      if (!datos || typeof datos !== "object") return null;
      const d = { ...(datos as Record<string, unknown>) };
      if (typeof d.ev_minimo_pct === "number" && d.ev_minimo === undefined) d.ev_minimo = d.ev_minimo_pct / 100;
      return normalizarBanca(d);
    },
    almacenamiento,
  });
}

export const almacenBanca = crearAlmacenBanca();
