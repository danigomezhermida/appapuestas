/**
 * Selección de la fuente de datos: Supabase si existen las variables públicas,
 * si no el dataset de demostración (CONTRACTS §7).
 *
 * Con Cache Components (next.config.ts) las lecturas en Server Components deben ir
 * dentro de <Suspense>; usa `fuenteDatos()` (await connection() + fuente) en lugar
 * de `getDataSource()` directamente en páginas.
 */
import { connection } from "next/server";
import { DemoDataSource } from "./demo";
import type { DataSource } from "./fuente";
import { SupabaseDataSource } from "./supabase";

export * from "./fuente";

export function configSupabase(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return url && anonKey ? { url, anonKey } : null;
}

/** true si la web usa datos sintéticos (para el aviso "Datos de demostración"). */
export const isDemo: boolean = configSupabase() === null;

let instancia: DataSource | null = null;

export function getDataSource(): DataSource {
  if (instancia) return instancia;
  const cfg = configSupabase();
  instancia = cfg ? new SupabaseDataSource(cfg.url, cfg.anonKey) : new DemoDataSource();
  return instancia;
}

/** Para Server Components / Route Handlers: marca la petición como dinámica y devuelve la fuente. */
export async function fuenteDatos(): Promise<DataSource> {
  await connection();
  return getDataSource();
}
