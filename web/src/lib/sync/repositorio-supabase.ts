/**
 * RepositorioCuenta sobre Supabase (cliente del navegador con la sesión del usuario).
 * RLS (0002_rls.sql) limita cada consulta a las filas de `auth.uid()`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BancaConfig } from "../engine/banca";
import type { BancaRemota, FilaLineaRemota } from "./fusion";
import type { RepositorioCuenta } from "./sincronizador";

const LOTE = 200;
const MAX_FILAS = 5000;

function error(e: { message?: string } | null): never | void {
  if (e) throw new Error(e.message || "Error de Supabase");
}

export function crearRepositorioSupabase(sb: SupabaseClient, userId: string): RepositorioCuenta {
  return {
    async leerLineas() {
      const filas: FilaLineaRemota[] = [];
      for (let desde = 0; desde < MAX_FILAS; desde += 1000) {
        const { data, error: e } = await sb
          .from("seguimiento_lineas")
          .select("*")
          .eq("user_id", userId)
          .order("creado_en", { ascending: false })
          .range(desde, desde + 999);
        error(e);
        filas.push(...((data ?? []) as FilaLineaRemota[]));
        if (!data || data.length < 1000) break;
      }
      return filas;
    },

    async subirLineas(filas) {
      const fallidas: string[] = [];
      for (let i = 0; i < filas.length; i += LOTE) {
        const lote = filas.slice(i, i + LOTE);
        const { error: e } = await sb.from("seguimiento_lineas").upsert(lote, { onConflict: "user_id,client_id" });
        if (!e) continue;
        // Un fallo (p. ej. una FK a un partido que ya no existe) invalida el lote: reintento fila a fila.
        if (lote.length === 1) {
          fallidas.push(lote[0].client_id ?? "");
          continue;
        }
        const antes = fallidas.length;
        for (const f of lote) {
          const { error: e1 } = await sb.from("seguimiento_lineas").upsert([f], { onConflict: "user_id,client_id" });
          if (e1) fallidas.push(f.client_id ?? "");
        }
        if (fallidas.length - antes === lote.length) error(e);
      }
      return { fallidas };
    },

    async borrarLineas(ids) {
      for (let i = 0; i < ids.length; i += LOTE) {
        const { error: e } = await sb.from("seguimiento_lineas").delete().eq("user_id", userId).in("client_id", ids.slice(i, i + LOTE));
        error(e);
      }
    },

    async leerBanca(): Promise<BancaRemota | null> {
      const { data, error: e } = await sb.from("preferencias_usuario").select("banca, actualizado_en").eq("user_id", userId).maybeSingle();
      error(e);
      return data ? { banca: data.banca, actualizado_en: data.actualizado_en as string } : null;
    },

    async subirBanca(banca: BancaConfig, actualizadoEn: string) {
      const { error: e } = await sb
        .from("preferencias_usuario")
        .upsert({ user_id: userId, banca, actualizado_en: actualizadoEn }, { onConflict: "user_id" });
      error(e);
    },
  };
}
