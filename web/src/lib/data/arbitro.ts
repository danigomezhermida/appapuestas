/**
 * Datos del perfil de árbitro (servidor): temporada actual (la de la liga de su último
 * partido), selector explícito de la anterior, medias vs la liga y partidos pitados.
 */
import { temporadaAnterior, temporadaPorFecha } from "../temporada";
import type { Arbitro, Liga, VArbitroTemporada } from "../types";
import type { DataSource, MediasArbitrajeLiga, PartidoArbitro } from "./fuente";

/** Máximo de partidos listados por temporada (una temporada completa de liga). */
export const LIMITE_PARTIDOS_ARBITRO = 60;

export interface DatosPerfilArbitro {
  arbitro: Arbitro;
  liga: Liga | null;
  actual: string;
  temporadas: [string, string];
  temporada: string;
  datos: VArbitroTemporada | null;
  mediasLiga: MediasArbitrajeLiga | null;
  partidos: PartidoArbitro[];
}

export async function cargarPerfilArbitro(ds: DataSource, id: number, pedida: string | null): Promise<DatosPerfilArbitro | null> {
  const [arbitro, recientes] = await Promise.all([ds.getArbitro(id), ds.getUltimosPartidosArbitro(id, 1)]);
  if (!arbitro) return null;
  const liga = recientes[0]?.partido.liga ?? null;
  const actual = liga ? await ds.getTemporadaActual(liga.id) : temporadaPorFecha(ds.ahora());
  const temporadas: [string, string] = [actual, temporadaAnterior(actual)];
  const temporada = pedida && temporadas.includes(pedida) ? pedida : actual;
  const [datos, mediasLiga, partidos] = await Promise.all([
    ds.getArbitroTemporada(id, temporada),
    liga ? ds.getMediasArbitrajeLiga(liga.id, temporada) : Promise.resolve(null),
    ds.getUltimosPartidosArbitro(id, LIMITE_PARTIDOS_ARBITRO, temporada),
  ]);
  return { arbitro, liga, actual, temporadas, temporada, datos, mediasLiga, partidos };
}
