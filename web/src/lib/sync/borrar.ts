/**
 * Borrado de los datos guardados en la cuenta (derecho de supresión, RGPD art. 17): líneas
 * seguidas y preferencias (banca). RLS (0002_rls.sql) sólo permite borrar las filas propias.
 * La identidad de acceso (email en Supabase Auth) no se puede borrar con la clave anon:
 * se solicita al responsable (ver /privacidad).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export async function borrarDatosCuenta(sb: Pick<SupabaseClient, "from">, userId: string): Promise<void> {
  const lineas = await sb.from("seguimiento_lineas").delete().eq("user_id", userId);
  if (lineas.error) throw new Error(lineas.error.message || "No se pudieron borrar las líneas.");
  const prefs = await sb.from("preferencias_usuario").delete().eq("user_id", userId);
  if (prefs.error) throw new Error(prefs.error.message || "No se pudo borrar la banca.");
}
