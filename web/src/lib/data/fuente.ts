/**
 * Interfaz de acceso a datos de la web. Dos implementaciones:
 *  - SupabaseDataSource: clave anon, sólo lectura, usa tablas + vistas (0003).
 *  - DemoDataSource: dataset sintético determinista (CONTRACTS §7).
 * Todas las fechas en ISO UTC; los rangos son [desde, hasta).
 */
import type { PriorPosicionLiga } from "../engine/modelo";
import type { DatosResolucion } from "../storage/resolver";
import type {
  Arbitro,
  Equipo,
  Jugador,
  Liga,
  Partido,
  PartidoOnce,
  StatsEquipoPartido,
  StatsJugadorPartido,
  VArbitroTemporada,
  VEquipoTemporada,
  VEstadoSync,
  VLigaMedias,
} from "../types";

export interface PartidoDetalle extends Partido {
  liga: Liga;
  local: Equipo;
  visitante: Equipo;
  arbitro: Arbitro | null;
}

export interface EquipoDetalle extends Equipo {
  liga: Liga | null;
}

export interface JugadorDetalle extends Jugador {
  equipo: Equipo | null;
  liga: Liga | null;
}

export interface OnceDetalle extends PartidoOnce {
  jugador: Jugador;
}

/** Partido pitado por un árbitro con sus totales (ambos equipos). */
export interface PartidoArbitro {
  partido: PartidoDetalle;
  faltas: number | null;
  amarillas: number;
  rojas: number;
  penaltis: number;
}

/** Medias arbitrales de una liga y temporada por partido (ambos equipos), para comparar árbitros. */
export interface MediasArbitrajeLiga {
  liga_id: number;
  temporada: string;
  partidos: number;
  faltas_pp: number | null;
  amarillas_pp: number | null;
  rojas_pp: number | null;
  tarjetas_pp: number | null;
  penaltis_pp: number | null;
}

export interface ResultadoBusqueda {
  jugadores: JugadorDetalle[];
  equipos: EquipoDetalle[];
}

export interface ProximoPartidoJugador {
  partido: PartidoDetalle;
  /** Fila del once (previsto u oficial) si existe. */
  once: PartidoOnce | null;
}

export interface FiltroPartidos {
  /** ISO UTC inclusive. */
  desde: string;
  /** ISO UTC exclusivo. */
  hasta: string;
  ligaIds?: number[];
}

export interface OpcionesPartidosEquipo {
  temporada?: string;
  desde?: string;
  hasta?: string;
  /** Sólo con stats completas. */
  soloCompletos?: boolean;
  limite?: number;
  orden?: "asc" | "desc";
}

export interface DataSource {
  readonly isDemo: boolean;
  /** Nombre legible de la fuente ("Supabase" / "Datos de demostración"). */
  readonly nombre: string;

  /** Instante "ahora" de la fuente (la demo puede fijarlo en tests). */
  ahora(): Date;

  // Catálogo
  getLigas(): Promise<Liga[]>;
  getLiga(id: number): Promise<Liga | null>;
  /** Temporada máxima presente en `partidos` para la liga (o por fecha). */
  getTemporadaActual(ligaId: number): Promise<string>;
  getEquipo(id: number): Promise<EquipoDetalle | null>;
  getEquiposLiga(ligaId: number): Promise<Equipo[]>;
  getJugador(id: number): Promise<JugadorDetalle | null>;
  /** Plantillas (jugadores activos) de un conjunto de equipos. */
  getJugadoresEquipos(equipoIds: number[]): Promise<Jugador[]>;
  getArbitro(id: number): Promise<Arbitro | null>;

  // Partidos
  /** Partidos en un rango de fechas con liga, equipos, árbitro y estado del once. */
  getPartidos(f: FiltroPartidos): Promise<PartidoDetalle[]>;
  getPartido(id: number): Promise<PartidoDetalle | null>;
  getPartidosEquipo(equipoId: number, op?: OpcionesPartidosEquipo): Promise<PartidoDetalle[]>;
  /** Próximo partido (programado) de un equipo a partir de ahora. */
  getProximoPartidoEquipo(equipoId: number): Promise<PartidoDetalle | null>;
  /** Próximo partido del equipo del jugador + su fila de once si existe. */
  getProximoPartidoJugador(jugadorId: number): Promise<ProximoPartidoJugador | null>;
  /** Onces (previstos u oficiales) de un partido. */
  getOnces(partidoId: number): Promise<OnceDetalle[]>;
  /** Onces de varios partidos de una vez (evita N+1 consultas en Tendencias). */
  getOncesPartidos(partidoIds: number[]): Promise<OnceDetalle[]>;
  /** Filas de once de un jugador en varios partidos. */
  getOncesJugador(jugadorId: number, partidoIds: number[]): Promise<PartidoOnce[]>;

  // Stats
  /** Filas de un jugador (temporadas indicadas), más reciente primero. */
  getStatsJugador(jugadorId: number, temporadas: string[]): Promise<StatsJugadorPartido[]>;
  /** Filas de jugadores de varios equipos (Tendencias), más reciente primero. */
  getStatsJugadoresEquipos(equipoIds: number[], temporada: string): Promise<StatsJugadorPartido[]>;
  /** Todas las filas de jugador de una liga y temporada (con `antes`, sólo fecha_utc < antes). */
  getStatsJugadoresLiga(ligaId: number, temporada: string, antes?: string): Promise<StatsJugadorPartido[]>;
  /**
   * Tasas por 90 por posición de una liga y temporada (prior del modelo). Con `antes` (ISO),
   * sólo con partidos anteriores: «foto» pre-partido sin datos posteriores al inicio.
   */
  getPriorPosicion(ligaId: number, temporada: string, antes?: string): Promise<PriorPosicionLiga>;
  /** Filas de un equipo (temporadas indicadas), más reciente primero. */
  getStatsEquipo(equipoId: number, temporadas: string[]): Promise<StatsEquipoPartido[]>;
  /** Filas de varios equipos en una temporada (Tendencias de equipos), más reciente primero. */
  getStatsEquipos(equipoIds: number[], temporada: string): Promise<StatsEquipoPartido[]>;
  /**
   * Filas de equipo de una liga y temporada (sólo partidos de esa liga), opcionalmente sólo
   * las de partidos con fecha_utc < `antes`: base para recalcular v_equipo_temporada y
   * v_liga_medias «a fecha» sin datos posteriores.
   */
  getStatsEquiposLiga(ligaId: number, temporada: string, antes?: string): Promise<StatsEquipoPartido[]>;
  /** Filas de equipo y jugador de un partido. */
  getStatsPartido(partidoId: number): Promise<{ equipos: StatsEquipoPartido[]; jugadores: StatsJugadorPartido[] }>;

  // Vistas agregadas
  /** v_equipo_temporada (total/local/visitante). */
  getEquipoTemporada(equipoId: number, temporada: string): Promise<VEquipoTemporada[]>;
  getEquiposTemporadaLiga(ligaId: number, temporada: string): Promise<VEquipoTemporada[]>;
  /** v_liga_medias (total/local/visitante). */
  getLigaMedias(ligaId: number, temporada: string): Promise<VLigaMedias[]>;
  getArbitroTemporada(arbitroId: number, temporada: string): Promise<VArbitroTemporada | null>;
  /**
   * Últimos partidos pitados (con stats completas), más reciente primero; opcionalmente de una
   * temporada y sólo anteriores a `antes` (ISO, exclusivo).
   */
  getUltimosPartidosArbitro(arbitroId: number, limite?: number, temporada?: string, antes?: string): Promise<PartidoArbitro[]>;
  /** Medias por partido de faltas, tarjetas y penaltis de una liga y temporada (con `antes`, sólo partidos anteriores). */
  getMediasArbitrajeLiga(ligaId: number, temporada: string, antes?: string): Promise<MediasArbitrajeLiga | null>;
  getEstadoSync(): Promise<VEstadoSync[]>;

  // Búsqueda y resolución
  buscar(q: string, limite?: number): Promise<ResultadoBusqueda>;
  /** Partidos + filas necesarias para resolver líneas locales. */
  getDatosResolucion(partidoIds: number[], jugadorIds: number[]): Promise<DatosResolucion>;
}

/** Normaliza texto para búsqueda (minúsculas, sin acentos). */
export function normalizarTexto(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export const LIMITE_BUSQUEDA = 8;
