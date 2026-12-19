from __future__ import annotations

from datetime import UTC, datetime, timedelta

from futbol_etl import transform
from futbol_etl.db import COLS_STATS_EQUIPO, COLS_STATS_JUGADOR
from futbol_etl.db import EstadoPartidoBD as E
from futbol_etl.jobs import seleccionar_pendientes
from futbol_etl.providers.fotmob import parsear_calendario, parsear_detalle

FECHA = datetime(2026, 12, 13, 20, tzinfo=UTC)
CTX = transform.ContextoPartido(
    partido_id=10, liga_id=2, local_id=100, visitante_id=200, temporada="2026-27", fecha_utc=FECHA
)


def test_filas_stats_equipo_concedidos_y_partes(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    filas = transform.filas_stats_equipo(d, CTX)
    assert len(filas) == 2
    assert all(set(f) == set(COLS_STATS_EQUIPO) for f in filas)
    loc, vis = filas
    assert (loc["equipo_id"], loc["rival_id"], loc["es_local"]) == (100, 200, True)
    assert (vis["equipo_id"], vis["rival_id"], vis["es_local"]) == (200, 100, False)
    for f in filas:
        assert (f["temporada"], f["liga_id"], f["fecha_utc"], f["partido_id"]) == ("2026-27", 2, FECHA, 10)
    assert (loc["goles"], loc["goles_encajados"], loc["goles_1p"], loc["goles_2p"]) == (2, 1, 1, 1)
    assert (vis["goles"], vis["goles_encajados"], vis["goles_1p"], vis["goles_2p"]) == (1, 2, 1, 0)
    assert (loc["goles_encajados_1p"], loc["goles_encajados_2p"]) == (1, 0)
    assert (loc["xg"], loc["xga"], vis["xg"], vis["xga"]) == (2.31, 1.12, 1.12, 2.31)
    assert (loc["remates"], loc["remates_concedidos"], vis["remates_concedidos"]) == (15, 9, 15)
    assert (loc["remates_puerta"], loc["remates_puerta_concedidos"]) == (6, 3)
    assert (loc["corners"], loc["corners_concedidos"], loc["corners_1p"], loc["corners_2p"]) == (7, 4, 3, 4)
    assert (loc["faltas_cometidas"], loc["faltas_recibidas"]) == (12, 14)
    assert (vis["faltas_cometidas"], vis["faltas_recibidas"]) == (14, 12)
    assert (loc["amarillas"], loc["rojas"], loc["amarillas_rival"], loc["rojas_rival"]) == (2, 0, 2, 1)
    assert (vis["amarillas_rival"], vis["rojas_rival"]) == (2, 0)
    assert (loc["posesion"], vis["posesion"]) == (58.0, 42.0)


def test_corners_2p_derivados_si_solo_hay_1p(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    d.stats_local.segunda_parte = None
    loc = transform.filas_stats_equipo(d, CTX)[0]
    assert loc["corners_2p"] == 7 - 3


def test_sin_stats_solo_goles(fx):
    d = parsear_detalle(fx("fotmob_match_4800002.json"))
    loc, vis = transform.filas_stats_equipo(d, CTX)
    assert (loc["goles"], loc["goles_1p"], loc["goles_2p"]) == (1, 1, 0)
    assert (vis["goles"], vis["goles_1p"], vis["goles_2p"]) == (1, 0, 1)
    assert loc["remates"] is None and loc["xga"] is None and loc["corners_2p"] is None


def test_partido_no_finalizado_no_genera_stats(fx):
    d = parsear_detalle(fx("fotmob_match_4800003.json"))
    assert transform.filas_stats_equipo(d, CTX) == []
    assert transform.filas_stats_jugador(d, CTX, {}) == []


def test_goles_2p_desconocido_si_falta_1p(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    d.goles_local_1p = d.goles_visitante_1p = None
    loc = transform.filas_stats_equipo(d, CTX)[0]
    assert loc["goles_2p"] is None and loc["goles_encajados_2p"] is None


def test_filas_stats_jugador(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    ids = {j.jugador.fuente_id: i for i, j in enumerate(d.jugadores, start=1000)}
    filas = transform.filas_stats_jugador(d, CTX, ids)
    assert len(filas) == 27
    assert all(set(f) == set(COLS_STATS_JUGADOR) for f in filas)
    lewa = next(f for f in filas if f["jugador_id"] == ids["fotmob:1100011"])
    assert (lewa["equipo_id"], lewa["rival_id"], lewa["es_local"]) == (200, 100, False)
    assert (lewa["goles"], lewa["minutos"], lewa["es_titular"], lewa["posicion"]) == (1, 90, True, "DEL")
    # jugador con 0 minutos o sin id interno -> sin fila
    d.jugadores[0].minutos = 0
    del ids["fotmob:1100011"]
    assert len(transform.filas_stats_jugador(d, CTX, ids)) == 25


def test_filas_onces(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    refs = transform.jugadores_de_detalle(d)
    assert len(refs) == 30  # 16 + 14 convocados
    ids_j = {fid: i for i, fid in enumerate(refs, start=1)}
    filas = transform.filas_onces(d, 10, {"fotmob:8633": 100, "fotmob:8634": 200}, ids_j)
    assert len(filas) == 30
    tit = [f for f in filas if f["es_titular"]]
    assert len(tit) == 22 and all(f["prob_titular"] == 1.0 and f["tipo"] == "oficial" for f in tit)
    assert all(f["prob_titular"] == 0.0 for f in filas if not f["es_titular"])
    prev = parsear_detalle(fx("fotmob_match_4800003.json"))
    refs_p = transform.jugadores_de_detalle(prev)
    filas_p = transform.filas_onces(
        prev, 11, {"fotmob:8634": 200, "fotmob:9906": 300}, {f: i for i, f in enumerate(refs_p)}
    )
    assert len(filas_p) == 22 and all(f["tipo"] == "previsto" and f["prob_titular"] is None for f in filas_p)


def test_fila_partido_detalle(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    f = transform.fila_partido_detalle(d, 2, 100, 200, 7)
    assert f["stats_completas"] is True and f["tipo_once"] == "oficial" and f["arbitro_id"] == 7
    assert (f["goles_local_1p"], f["goles_visitante_1p"], f["penaltis_visitante"]) == (1, 1, 1)


# =============================================================================
# Selección de partidos para la diaria
# =============================================================================
AHORA = datetime(2026, 12, 19, 5, 30, tzinfo=UTC)


def _ids(lista):
    return [p.fuente_id for p in lista]


def test_seleccion_primera_ejecucion(fx):
    cal = parsear_calendario(fx("fotmob_league_87.json"), "fotmob:87")
    nuevos, reint = seleccionar_pendientes(cal, {}, None, AHORA, 14)
    assert _ids(nuevos) == ["fotmob:4800007", "fotmob:4800005", "fotmob:4800001", "fotmob:4800002"]
    assert reint == []


def test_seleccion_con_estado_previo(fx):
    cal = parsear_calendario(fx("fotmob_league_87.json"), "fotmob:87")
    ultimo = datetime(2026, 12, 18, 5, 30, tzinfo=UTC)
    previo = {
        # sólo calendario (su detalle falló hace 19 días): fuera de la ventana
        "fotmob:4800007": E(1, "finalizado", False, datetime(2026, 11, 30, 20, tzinfo=UTC), "ninguno"),
        "fotmob:4800005": E(2, "finalizado", True, datetime(2026, 12, 6, tzinfo=UTC), "oficial", True),
        "fotmob:4800001": E(3, "programado", False, FECHA, "previsto"),  # acabó desde el último sync
        "fotmob:4800002": E(4, "finalizado", False, datetime(2026, 12, 14, tzinfo=UTC), "oficial", True),
    }
    nuevos, reint = seleccionar_pendientes(cal, previo, ultimo, AHORA, 14)
    assert _ids(nuevos) == ["fotmob:4800001"]
    # 4800002 cargado pero incompleto, dentro de los 14 días -> reintento
    assert _ids(reint) == ["fotmob:4800002"]
    # con una ventana más amplia, el que nunca llegó a cargarse se pide como nuevo
    nuevos, reint = seleccionar_pendientes(cal, previo, ultimo, AHORA, 30)
    assert _ids(nuevos) == ["fotmob:4800007", "fotmob:4800001"] and _ids(reint) == ["fotmob:4800002"]
    # ...y también si el último sync correcto es anterior (ETL parado semanas)
    nuevos, _ = seleccionar_pendientes(cal, previo, datetime(2026, 11, 20, tzinfo=UTC), AHORA, 14)
    assert "fotmob:4800007" in _ids(nuevos)


def test_seleccion_incompleto_de_la_ejecucion_anterior_es_reintento_no_nuevo(fx):
    """Un partido cargado (incompleto) en la ejecución anterior no vuelve a contar como nuevo
    aunque terminara poco antes de ella (margen del último sync)."""
    cal = parsear_calendario(fx("fotmob_league_87.json"), "fotmob:87")
    ultimo = FECHA + timedelta(hours=3)
    cargado = {"fotmob:4800001": E(3, "finalizado", False, FECHA, "oficial", True)}
    nuevos, reint = seleccionar_pendientes(cal, cargado, ultimo, AHORA, 14)
    assert "fotmob:4800001" not in _ids(nuevos) and "fotmob:4800001" in _ids(reint)
    # si sólo lo conocía el calendario (detalle fallido/interrumpido) sí es nuevo
    solo_cal = {"fotmob:4800001": E(3, "finalizado", False, FECHA, "ninguno", False)}
    nuevos, reint = seleccionar_pendientes(cal, solo_cal, ultimo, AHORA, 14)
    assert "fotmob:4800001" in _ids(nuevos) and "fotmob:4800001" not in _ids(reint)
    # completo -> nada que hacer
    completo = {"fotmob:4800001": E(3, "finalizado", True, FECHA, "oficial", True)}
    nuevos, reint = seleccionar_pendientes(cal, completo, ultimo, AHORA, 14)
    assert "fotmob:4800001" not in _ids(nuevos) + _ids(reint)
