/**
 * Tipo de competición de cada liga_id (PLAN §1.1, CONTRACTS §3): necesario para el filtro
 * anti-sesgo `Solo liga` / `Todas de club` / `Todo` sobre filas de stats.
 */
import type { TiposCompeticion } from "../engine/ventanas";
import type { TipoCompeticion } from "../types";
import type { DataSource } from "./fuente";

/**
 * Mapa liga_id → tipo para las ligas indicadas. Usa el catálogo (en caché) y consulta
 * individualmente las que no estén (p. ej. competiciones inactivas). Las que no existan
 * se omiten (el filtro las trata como 'liga').
 */
export async function tiposCompeticion(ds: DataSource, ligaIds: Iterable<number>): Promise<TiposCompeticion> {
  const ligas = await ds.getLigas();
  const mapa: Record<number, TipoCompeticion> = {};
  for (const l of ligas) mapa[l.id] = l.tipo;
  const faltan = [...new Set(ligaIds)].filter((id) => mapa[id] === undefined);
  const extra = await Promise.all(faltan.map((id) => ds.getLiga(id).catch(() => null)));
  for (const l of extra) if (l) mapa[l.id] = l.tipo;
  return mapa;
}
