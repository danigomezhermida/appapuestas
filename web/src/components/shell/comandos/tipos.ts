/** Forma de la respuesta de /api/buscar (Command Bar y página /buscar). */
import type { EstadoPartido, Posicion } from "@/lib/types";

export interface EquipoMin {
  id: number;
  nombre: string;
  escudo_url: string | null;
}

export interface JugadorBusqueda {
  id: number;
  nombre: string;
  posicion: Posicion | null;
  dorsal: number | null;
  foto_url: string | null;
  equipo: EquipoMin | null;
  liga: string | null;
}

export interface EquipoBusqueda extends EquipoMin {
  liga: string | null;
}

export interface PartidoBusqueda {
  id: number;
  fecha_utc: string;
  estado: EstadoPartido;
  liga: string;
  local: EquipoMin;
  visitante: EquipoMin;
  goles_local: number | null;
  goles_visitante: number | null;
}

export interface ArbitroBusqueda {
  id: number;
  nombre: string;
  pais: string | null;
  /** Liga en la que más ha pitado en el periodo consultado. */
  liga: string | null;
  partidos: number;
}

export interface ResultadosBusqueda {
  jugadores: JugadorBusqueda[];
  equipos: EquipoBusqueda[];
  /** Hoy y próximos 7 días (Madrid). */
  partidos: PartidoBusqueda[];
  arbitros: ArbitroBusqueda[];
}

export const RESULTADOS_VACIOS: ResultadosBusqueda = { jugadores: [], equipos: [], partidos: [], arbitros: [] };

/** Minúsculas sin acentos (coincidencia insensible a acentos y mayúsculas). */
export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Todas las palabras de la consulta aparecen en el texto (normalizados). */
export function coincide(texto: string, consulta: string): boolean {
  const t = normalizar(texto);
  return normalizar(consulta)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => t.includes(w));
}
