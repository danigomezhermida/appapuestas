/** Forma compacta de los resultados de /api/buscar (lo que necesita el desplegable). */
import type { ResultadoBusqueda } from "./data/fuente";
import type { Posicion } from "./types";

export interface ResultadoBusquedaApi {
  jugadores: { id: number; nombre: string; posicion: Posicion | null; equipo_id: number | null; equipo: string | null; liga: string | null }[];
  equipos: { id: number; nombre: string; liga: string | null }[];
}

export function compactarBusqueda(r: ResultadoBusqueda): ResultadoBusquedaApi {
  return {
    jugadores: r.jugadores.map((j) => ({
      id: j.id,
      nombre: j.nombre,
      posicion: j.posicion,
      equipo_id: j.equipo_id,
      equipo: j.equipo?.nombre ?? null,
      liga: j.liga?.nombre ?? null,
    })),
    equipos: r.equipos.map((e) => ({ id: e.id, nombre: e.nombre, liga: e.liga?.nombre ?? null })),
  };
}
