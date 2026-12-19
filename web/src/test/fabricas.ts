/** Fábricas de filas para tests. */
import type { StatsEquipoPartido, StatsJugadorPartido, VEquipoTemporada, VLigaMedias } from "@/lib/types";

let seq = 0;

export function filaJugador(p: Partial<StatsJugadorPartido> = {}): StatsJugadorPartido {
  seq++;
  return {
    partido_id: seq,
    jugador_id: 1,
    equipo_id: 10,
    rival_id: 20,
    liga_id: 1,
    temporada: "2026-27",
    fecha_utc: new Date(Date.UTC(2026, 8, 1) + seq * 86_400_000).toISOString(),
    es_local: true,
    es_titular: true,
    minutos: 90,
    posicion: "DEL",
    remates: 0,
    remates_puerta: 0,
    faltas_cometidas: 0,
    faltas_recibidas: 0,
    entradas: 0,
    amarillas: 0,
    rojas: 0,
    goles: 0,
    asistencias: 0,
    xg: 0,
    xgot: 0,
    ...p,
  };
}

/** Serie de filas con fechas consecutivas (la primera es la más antigua). */
export function serieJugador(valores: Partial<StatsJugadorPartido>[], base: Partial<StatsJugadorPartido> = {}): StatsJugadorPartido[] {
  const t0 = Date.UTC(2026, 7, 15);
  return valores.map((v, i) =>
    filaJugador({ ...base, ...v, fecha_utc: new Date(t0 + i * 7 * 86_400_000).toISOString(), partido_id: 1000 + i }),
  );
}

export function filaEquipo(p: Partial<StatsEquipoPartido> = {}): StatsEquipoPartido {
  seq++;
  return {
    partido_id: seq,
    equipo_id: 10,
    rival_id: 20,
    es_local: true,
    temporada: "2026-27",
    liga_id: 1,
    fecha_utc: new Date(Date.UTC(2026, 8, 1) + seq * 86_400_000).toISOString(),
    goles: 1,
    goles_encajados: 1,
    goles_1p: 0,
    goles_encajados_1p: 0,
    goles_2p: 1,
    goles_encajados_2p: 1,
    xg: 1.2,
    xga: 1.1,
    remates: 12,
    remates_concedidos: 11,
    remates_puerta: 4,
    remates_puerta_concedidos: 4,
    corners: 5,
    corners_concedidos: 5,
    corners_1p: null,
    corners_2p: null,
    faltas_cometidas: 11,
    faltas_recibidas: 11,
    amarillas: 2,
    rojas: 0,
    amarillas_rival: 2,
    rojas_rival: 0,
    posesion: 50,
    ...p,
  };
}

export function serieEquipo(valores: Partial<StatsEquipoPartido>[], base: Partial<StatsEquipoPartido> = {}): StatsEquipoPartido[] {
  const t0 = Date.UTC(2026, 7, 15);
  return valores.map((v, i) =>
    filaEquipo({ ...base, ...v, fecha_utc: new Date(t0 + i * 7 * 86_400_000).toISOString(), partido_id: 2000 + i }),
  );
}

export function ligaMedias(p: Partial<VLigaMedias> = {}): VLigaMedias {
  return {
    liga_id: 1,
    temporada: "2026-27",
    condicion: "total",
    filas: 300,
    goles: 1.4,
    goles_1p: 0.6,
    xg: 1.35,
    remates: 12,
    remates_puerta: 4,
    corners: 5,
    faltas_cometidas: 11,
    faltas_recibidas: 11,
    tarjetas: 2,
    posesion: 50,
    ...p,
  };
}

export function equipoTemporada(p: Partial<VEquipoTemporada> = {}): VEquipoTemporada {
  return {
    equipo_id: 20,
    liga_id: 1,
    temporada: "2026-27",
    condicion: "total",
    partidos: 16,
    goles: 1.4,
    goles_encajados: 1.4,
    goles_1p: 0.6,
    goles_encajados_1p: 0.6,
    goles_2p: 0.8,
    goles_encajados_2p: 0.8,
    xg: 1.35,
    xga: 1.35,
    remates: 12,
    remates_concedidos: 12,
    remates_puerta: 4,
    remates_puerta_concedidos: 4,
    corners: 5,
    corners_concedidos: 5,
    faltas_cometidas: 11,
    faltas_recibidas: 11,
    tarjetas: 2,
    tarjetas_rival: 2,
    posesion: 50,
    btts_rate: 0.5,
    ...p,
  };
}
