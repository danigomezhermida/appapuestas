/**
 * Cliente de Supabase Auth en el navegador. Sólo existe si están las variables públicas
 * (en modo demo la cuenta está oculta). Se importa bajo demanda para no cargar supabase-js
 * en el bundle inicial.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const CUENTA_DISPONIBLE = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim());

let promesa: Promise<SupabaseClient | null> | null = null;

export function clienteAuth(): Promise<SupabaseClient | null> {
  if (!CUENTA_DISPONIBLE || typeof window === "undefined") return Promise.resolve(null);
  promesa ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // PKCE: el enlace mágico vuelve con ?code= y se canjea en este navegador.
        flowType: "pkce",
        storageKey: "futbol-valor:auth",
      },
    }),
  );
  return promesa;
}
