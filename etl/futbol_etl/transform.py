"""Transformaciones puras: dataclasses del proveedor → filas de las tablas SQL.

Sin E/S: se testean sin base de datos. ``db.py`` resuelve los ids internos y llama a
estas funciones con ellos.

Reglas (docs/PLAN.md §2.3, docs/CONTRACTS.md):
* Una fila de ``stats_equipo_partido`` por equipo; las columnas "concedidas"/"rival"
  salen de la fila del otro equipo.
* ``goles_2p = goles - goles_1p``.
* Columnas desnormalizadas (temporada, liga_id, fecha_utc, rival_id, es_local) siempre
  coherentes con ``partidos``.
* ``stats_jugador_partido`` sólo para jugadores que han jugado (minutos > 0): el
  resolver anula las líneas de jugadores sin fila o con 0 minutos.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from futbol_etl.providers.base import (
    CalendarioLiga,
    DetallePartido,
    EquipoRef,
    JugadorRef,
    PartidoCalendario,
    StatsEquipoPartido,
    StatsEquipoPeriodo,
)


@dataclass(frozen=True)
class ContextoPartido:
    """Ids internos ya resueltos para un partido."""

    partido_id: int
    liga_id: int
    local_id: int
    visitante_id: int
    temporada: str
    fecha_utc: datetime


def fila_equipo(e: EquipoRef, liga_id: int | None) -> dict[str, Any]:
    return {
        "fuente_id": e.fuente_id,
        "nombre": e.nombre,
        "nombre_corto": e.nombre_corto,
        "escudo_url": e.escudo_url,
        "liga_id": liga_id,
    }


def fila_jugador(j: JugadorRef, equipo_id: int | None) -> dict[str, Any]:
    return {
        "fuente_id": j.fuente_id,
        "nombre": j.nombre,
        "equipo_id": equipo_id,
        "posicion": j.posicion,
        "dorsal": j.dorsal,
        "foto_url": j.foto_url,
    }


def equipos_de_calendario(cal: CalendarioLiga) -> list[EquipoRef]:
    vistos: dict[str, EquipoRef] = {}
    for p in cal.partidos:
        for e in (p.local, p.visitante):
            vistos.setdefault(e.fuente_id, e)
    return list(vistos.values())


def fila_partido_calendario(
    p: PartidoCalendario, liga_id: int, ids_equipos: dict[str, int]
) -> dict[str, Any]:
    return {
        "fuente_id": p.fuente_id,
        "liga_id": liga_id,
        "temporada": p.temporada,
        "jornada": p.jornada,
        "fecha_utc": p.fecha_utc,
        "estado": p.estado,
        "local_id": ids_equipos[p.local.fuente_id],
        "visitante_id": ids_equipos[p.visitante.fuente_id],
        "goles_local": p.goles_local,
        "goles_visitante": p.goles_visitante,
    }


def fila_partido_detalle(
    d: DetallePartido,
    liga_id: int,
    local_id: int,
    visitante_id: int,
    arbitro_id: int | None,
) -> dict[str, Any]:
    return {
        "fuente_id": d.fuente_id,
        "liga_id": liga_id,
        "temporada": d.temporada,
        "jornada": d.jornada,
        "fecha_utc": d.fecha_utc,
        "estado": d.estado,
        "local_id": local_id,
        "visitante_id": visitante_id,
        "goles_local": d.goles_local,
        "goles_visitante": d.goles_visitante,
        "goles_local_1p": d.goles_local_1p,
        "goles_visitante_1p": d.goles_visitante_1p,
        "penaltis_local": d.penaltis_local,
        "penaltis_visitante": d.penaltis_visitante,
        "arbitro_id": arbitro_id,
        "tipo_once": d.tipo_once,
        "stats_completas": d.stats_completas,
    }


def _resta(a: int | None, b: int | None) -> int | None:
    return None if a is None or b is None else a - b


def _periodo(s: StatsEquipoPartido | None, cual: str) -> StatsEquipoPeriodo:
    if s is None:
        return StatsEquipoPeriodo()
    if cual == "total":
        return s.total
    p = s.primera_parte if cual == "1p" else s.segunda_parte
    return p or StatsEquipoPeriodo()


def _redondeo(v: float | None, dec: int) -> float | None:
    return None if v is None else round(float(v), dec)


def filas_stats_equipo(d: DetallePartido, ctx: ContextoPartido) -> list[dict[str, Any]]:
    """Dos filas (local y visitante) si el partido terminó y se conoce el marcador."""
    if not d.finalizado or d.goles_local is None or d.goles_visitante is None:
        return []
    lados = [
        (ctx.local_id, ctx.visitante_id, True, d.goles_local, d.goles_visitante,
         d.goles_local_1p, d.goles_visitante_1p, d.stats_local, d.stats_visitante),
        (ctx.visitante_id, ctx.local_id, False, d.goles_visitante, d.goles_local,
         d.goles_visitante_1p, d.goles_local_1p, d.stats_visitante, d.stats_local),
    ]  # fmt: skip
    filas = []
    for equipo_id, rival_id, es_local, g, ge, g1, ge1, propio, rival in lados:
        t, tr = _periodo(propio, "total"), _periodo(rival, "total")
        p1, p2 = _periodo(propio, "1p"), _periodo(propio, "2p")
        corners_1p = p1.corners
        corners_2p = p2.corners
        if corners_2p is None and corners_1p is not None and t.corners is not None:
            corners_2p = t.corners - corners_1p
        filas.append(
            {
                "partido_id": ctx.partido_id,
                "equipo_id": equipo_id,
                "rival_id": rival_id,
                "es_local": es_local,
                "temporada": ctx.temporada,
                "liga_id": ctx.liga_id,
                "fecha_utc": ctx.fecha_utc,
                "goles": g,
                "goles_encajados": ge,
                "goles_1p": g1,
                "goles_encajados_1p": ge1,
                "goles_2p": _resta(g, g1),
                "goles_encajados_2p": _resta(ge, ge1),
                "xg": _redondeo(t.xg, 2),
                "xga": _redondeo(tr.xg, 2),
                "remates": t.remates,
                "remates_concedidos": tr.remates,
                "remates_puerta": t.remates_puerta,
                "remates_puerta_concedidos": tr.remates_puerta,
                "corners": t.corners,
                "corners_concedidos": tr.corners,
                "corners_1p": corners_1p,
                "corners_2p": corners_2p,
                "faltas_cometidas": t.faltas,
                "faltas_recibidas": tr.faltas,
                "amarillas": t.amarillas,
                "rojas": t.rojas,
                "amarillas_rival": tr.amarillas,
                "rojas_rival": tr.rojas,
                "posesion": _redondeo(t.posesion, 1),
            }
        )
    return filas


def filas_stats_jugador(
    d: DetallePartido,
    ctx: ContextoPartido,
    ids_jugadores: dict[str, int],
) -> list[dict[str, Any]]:
    if not d.finalizado:
        return []
    filas: dict[int, dict[str, Any]] = {}
    for j in d.jugadores:
        if not j.minutos or j.minutos <= 0:
            continue
        jugador_id = ids_jugadores.get(j.jugador.fuente_id)
        if jugador_id is None:
            continue
        equipo_id, rival_id = (
            (ctx.local_id, ctx.visitante_id) if j.es_local else (ctx.visitante_id, ctx.local_id)
        )
        filas[jugador_id] = {
            "partido_id": ctx.partido_id,
            "jugador_id": jugador_id,
            "equipo_id": equipo_id,
            "rival_id": rival_id,
            "liga_id": ctx.liga_id,
            "temporada": ctx.temporada,
            "fecha_utc": ctx.fecha_utc,
            "es_local": j.es_local,
            "es_titular": bool(j.es_titular),
            "minutos": min(130, j.minutos),
            "posicion": j.posicion,
            "remates": j.remates,
            "remates_puerta": j.remates_puerta,
            "faltas_cometidas": j.faltas_cometidas,
            "faltas_recibidas": j.faltas_recibidas,
            "entradas": j.entradas,
            "amarillas": j.amarillas,
            "rojas": j.rojas,
            "goles": j.goles,
            "asistencias": j.asistencias,
            "xg": _redondeo(j.xg, 2),
            "xgot": _redondeo(j.xgot, 2),
        }
    return list(filas.values())


def filas_onces(
    d: DetallePartido,
    partido_id: int,
    ids_equipos: dict[str, int],
    ids_jugadores: dict[str, int],
) -> list[dict[str, Any]]:
    filas: dict[int, dict[str, Any]] = {}
    for once in d.onces:
        equipo_id = ids_equipos.get(once.equipo_fuente_id)
        if equipo_id is None:
            continue
        for j in once.jugadores:
            jugador_id = ids_jugadores.get(j.jugador.fuente_id)
            if jugador_id is None:
                continue
            prob = None
            if once.tipo == "oficial":
                prob = 1.0 if j.es_titular else 0.0
            filas[jugador_id] = {
                "partido_id": partido_id,
                "equipo_id": equipo_id,
                "jugador_id": jugador_id,
                "es_titular": j.es_titular,
                "tipo": once.tipo,
                "prob_titular": prob,
                "posicion": j.posicion,
            }
    return list(filas.values())


def jugadores_de_detalle(d: DetallePartido) -> dict[str, tuple[JugadorRef, str]]:
    """``fuente_id`` → (JugadorRef, equipo_fuente_id) combinando stats y onces.

    Si un jugador aparece en ambos, se combinan los datos (posición/dorsal del once si
    faltan en stats).
    """
    salida: dict[str, tuple[JugadorRef, str]] = {}
    for once in d.onces:
        for j in once.jugadores:
            salida[j.jugador.fuente_id] = (j.jugador, once.equipo_fuente_id)
    for s in d.jugadores:
        previo = salida.get(s.jugador.fuente_id)
        ref = s.jugador
        if previo is not None:
            p = previo[0]
            ref = JugadorRef(
                ref.fuente_id,
                ref.nombre or p.nombre,
                ref.posicion or p.posicion,
                ref.dorsal if ref.dorsal is not None else p.dorsal,
                ref.foto_url or p.foto_url,
            )
        salida[s.jugador.fuente_id] = (ref, s.equipo_fuente_id)
    return salida
