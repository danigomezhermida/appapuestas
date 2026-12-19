/**
 * Tipos que reflejan literalmente el esquema SQL de `supabase/migrations/`.
 * Nombres de columnas idénticos a las migraciones (ver docs/CONTRACTS.md).
 *
 * Convenciones de mapeo PostgreSQL → TypeScript:
 *  - bigint / smallint / integer / numeric → number (PostgREST los serializa como número JSON)
 *  - timestamptz → string ISO-8601 (UTC)
 *  - columnas nullable → `T | null`
 */

// ---------- Enumerados (0001_schema.sql) ----------------------------------------
export type Posicion = "POR" | "DEF" | "MED" | "DEL";
export type EstadoPartido = "programado" | "en_juego" | "finalizado" | "aplazado" | "cancelado";
export type TipoOnce = "ninguno" | "previsto" | "oficial";
export type TipoCompeticion = "liga" | "copa" | "europa" | "seleccion";
export type SyncEstado = "ok" | "parcial" | "error";

export const POSICIONES: readonly Posicion[] = ["POR", "DEF", "MED", "DEL"] as const;
export const ESTADOS_PARTIDO: readonly EstadoPartido[] = [
  "programado",
  "en_juego",
  "finalizado",
  "aplazado",
  "cancelado",
] as const;

// ---------- Catálogo -------------------------------------------------------------
export interface Liga {
  id: number;
  slug: string;
  nombre: string;
  pais: string;
  nivel: number;
  tipo: TipoCompeticion;
  fuente_id: string;
  activa: boolean;
  orden: number;
}

export interface Equipo {
  id: number;
  fuente_id: string;
  nombre: string;
  nombre_corto: string | null;
  escudo_url: string | null;
  liga_id: number | null;
  actualizado_en: string;
}

export interface Jugador {
  id: number;
  fuente_id: string;
  nombre: string;
  equipo_id: number | null;
  posicion: Posicion | null;
  dorsal: number | null;
  foto_url: string | null;
  activo: boolean;
  actualizado_en: string;
}

export interface Arbitro {
  id: number;
  fuente_id: string;
  nombre: string;
  pais: string | null;
}

// ---------- Partidos -------------------------------------------------------------
export interface Partido {
  id: number;
  fuente_id: string;
  liga_id: number;
  temporada: string;
  jornada: number | null;
  fecha_utc: string;
  estado: EstadoPartido;
  local_id: number;
  visitante_id: number;
  goles_local: number | null;
  goles_visitante: number | null;
  goles_local_1p: number | null;
  goles_visitante_1p: number | null;
  penaltis_local: number | null;
  penaltis_visitante: number | null;
  arbitro_id: number | null;
  tipo_once: TipoOnce;
  stats_completas: boolean;
  actualizado_en: string;
}

export interface PartidoOnce {
  partido_id: number;
  equipo_id: number;
  jugador_id: number;
  es_titular: boolean;
  /** Sólo 'previsto' | 'oficial' (check de la tabla). */
  tipo: Exclude<TipoOnce, "ninguno">;
  prob_titular: number | null;
  posicion: Posicion | null;
  actualizado_en: string;
}

// ---------- Stats ----------------------------------------------------------------
export interface StatsEquipoPartido {
  partido_id: number;
  equipo_id: number;
  rival_id: number;
  es_local: boolean;
  temporada: string;
  liga_id: number;
  fecha_utc: string;
  goles: number | null;
  goles_encajados: number | null;
  goles_1p: number | null;
  goles_encajados_1p: number | null;
  goles_2p: number | null;
  goles_encajados_2p: number | null;
  xg: number | null;
  xga: number | null;
  remates: number | null;
  remates_concedidos: number | null;
  remates_puerta: number | null;
  remates_puerta_concedidos: number | null;
  corners: number | null;
  corners_concedidos: number | null;
  corners_1p: number | null;
  corners_2p: number | null;
  faltas_cometidas: number | null;
  faltas_recibidas: number | null;
  amarillas: number | null;
  rojas: number | null;
  amarillas_rival: number | null;
  rojas_rival: number | null;
  posesion: number | null;
}

export interface StatsJugadorPartido {
  partido_id: number;
  jugador_id: number;
  equipo_id: number;
  rival_id: number;
  liga_id: number;
  temporada: string;
  fecha_utc: string;
  es_local: boolean;
  es_titular: boolean;
  minutos: number;
  posicion: Posicion | null;
  remates: number | null;
  remates_puerta: number | null;
  faltas_cometidas: number | null;
  faltas_recibidas: number | null;
  entradas: number | null;
  amarillas: number | null;
  rojas: number | null;
  goles: number | null;
  asistencias: number | null;
  xg: number | null;
  xgot: number | null;
}

// ---------- ETL ------------------------------------------------------------------
export interface SyncLog {
  id: number;
  liga_id: number | null;
  ejecutado_en: string;
  tarea: string;
  estado: SyncEstado;
  partidos_nuevos: number;
  partidos_reintentados: number;
  detalle: Record<string, unknown>;
}

// ---------- Datos de usuario -----------------------------------------------------
export type ModoSeguimiento = "partido" | "radar";
export type TipoObjetivo = "jugador" | "equipo" | "partido";
export type Lado = "mas" | "menos";
export type EstadoLinea = "pendiente" | "verde" | "rojo" | "anulada";

export interface SeguimientoLinea {
  id: string;
  user_id: string;
  modo: ModoSeguimiento;
  partido_id: number | null;
  tipo_objetivo: TipoObjetivo;
  jugador_id: number | null;
  equipo_id: number | null;
  mercado: string;
  linea: number;
  lado: Lado;
  p_modelo: number | null;
  cuota_manual: number | null;
  ev_calculado: number | null;
  stake_u: number | null;
  stake_eur: number | null;
  nota: string | null;
  estado: EstadoLinea;
  valor_real: number | null;
  resuelta_en: string | null;
  creado_en: string;
  actualizado_en: string;
  client_id: string | null;
}

export interface PreferenciasUsuario {
  user_id: string;
  banca: Record<string, unknown>;
  actualizado_en: string;
}

// ---------- Vistas (0003_views.sql) ----------------------------------------------
export type Condicion = "total" | "local" | "visitante";

export interface VEquipoTemporada {
  equipo_id: number;
  liga_id: number;
  temporada: string;
  condicion: Condicion;
  partidos: number;
  goles: number | null;
  goles_encajados: number | null;
  goles_1p: number | null;
  goles_encajados_1p: number | null;
  goles_2p: number | null;
  goles_encajados_2p: number | null;
  xg: number | null;
  xga: number | null;
  remates: number | null;
  remates_concedidos: number | null;
  remates_puerta: number | null;
  remates_puerta_concedidos: number | null;
  corners: number | null;
  corners_concedidos: number | null;
  faltas_cometidas: number | null;
  faltas_recibidas: number | null;
  tarjetas: number | null;
  tarjetas_rival: number | null;
  posesion: number | null;
  btts_rate: number | null;
}

export interface VLigaMedias {
  liga_id: number;
  temporada: string;
  condicion: Condicion;
  filas: number;
  goles: number | null;
  goles_1p: number | null;
  xg: number | null;
  remates: number | null;
  remates_puerta: number | null;
  corners: number | null;
  faltas_cometidas: number | null;
  faltas_recibidas: number | null;
  tarjetas: number | null;
  posesion: number | null;
}

export interface VArbitroTemporada {
  arbitro_id: number;
  temporada: string;
  partidos: number;
  faltas_pp: number | null;
  amarillas_pp: number | null;
  rojas_pp: number | null;
  tarjetas_pp: number | null;
  penaltis: number | null;
  penaltis_pp: number | null;
}

export interface VEstadoSync {
  liga_id: number;
  nombre: string;
  ejecutado_en: string | null;
  estado: SyncEstado | null;
  tarea: string | null;
}

/** Columnas numéricas de v_equipo_temporada (para mapear métricas de concesión). */
export type MetricaEquipoTemporada = Exclude<
  keyof VEquipoTemporada,
  "equipo_id" | "liga_id" | "temporada" | "condicion" | "partidos"
>;
/** Columnas numéricas de v_liga_medias. */
export type MetricaLigaMedias = Exclude<keyof VLigaMedias, "liga_id" | "temporada" | "condicion" | "filas">;
