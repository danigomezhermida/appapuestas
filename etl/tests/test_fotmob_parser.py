"""Parser de FotMob contra fixtures con la forma pública conocida."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from futbol_etl.providers.base import ErrorProveedor
from futbol_etl.providers.fotmob import (
    MAPEO_STATS,
    Mapeo,
    mapear_estado,
    mapear_posicion,
    parsear_calendario,
    parsear_detalle,
    tipo_lineup,
)


def _jug(d, nombre):
    return next(j for j in d.jugadores if j.jugador.nombre == nombre)


# =============================================================================
# Calendario
# =============================================================================
def test_calendario_liga(fx):
    cal = parsear_calendario(fx("fotmob_league_87.json"), "fotmob:87")
    assert cal.temporada == "2026-27"
    assert cal.temporadas_disponibles == ["2026-27", "2025-26", "2024-25"]
    assert cal.nombre_liga == "LaLiga"
    por_id = {p.fuente_id: p for p in cal.partidos}
    assert len(por_id) == 7  # el partido malformado se descarta
    assert "fotmob:4800099" not in por_id
    m = por_id["fotmob:4800001"]
    assert m.estado == "finalizado"
    assert (m.goles_local, m.goles_visitante) == (2, 1)
    assert m.jornada == 16
    assert m.fecha_utc == datetime(2026, 12, 13, 20, tzinfo=UTC)
    assert m.local.fuente_id == "fotmob:8633" and m.local.nombre == "Real Madrid"
    assert m.visitante.nombre_corto == "Barcelona"
    assert por_id["fotmob:4800006"].estado == "aplazado"
    prox = por_id["fotmob:4800003"]
    assert prox.estado == "programado" and prox.goles_local is None


def test_calendario_forma_antigua_matches_allmatches(fx):
    data = fx("fotmob_league_87.json")
    data["matches"] = {"allMatches": data.pop("fixtures")["allMatches"]}
    del data["details"]["selectedSeason"]
    cal = parsear_calendario(data, "fotmob:87", "2026-27")
    assert cal.temporada == "2026-27"  # latestSeason
    assert len(cal.partidos) == 7


def test_calendario_sin_temporada_usa_fecha(fx):
    data = fx("fotmob_league_87.json")
    data["details"] = {}
    cal = parsear_calendario(data, "fotmob:87")
    assert cal.temporada == "2026-27"
    assert all(p.temporada == "2026-27" for p in cal.partidos)


def test_calendario_vacio_y_basura():
    cal = parsear_calendario({}, "fotmob:87", "2025-26")
    assert cal.partidos == [] and cal.temporada == "2025-26"
    with pytest.raises(ErrorProveedor):
        parsear_calendario([], "fotmob:87")  # type: ignore[arg-type]


# =============================================================================
# Partido completo (forma nueva)
# =============================================================================
def test_detalle_completo_cabecera(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"), "fotmob:4800001")
    assert d.fuente_id == "fotmob:4800001"
    assert d.liga_fuente_id == "fotmob:87"
    assert d.temporada == "2026-27"
    assert d.jornada == 16
    assert d.estado == "finalizado"
    assert (d.goles_local, d.goles_visitante) == (2, 1)
    assert (d.goles_local_1p, d.goles_visitante_1p) == (1, 1)
    assert (d.penaltis_local, d.penaltis_visitante) == (0, 1)
    assert d.local.escudo_url and d.local.escudo_url.endswith("8633.png")
    assert d.arbitro is not None
    assert d.arbitro.fuente_id == "fotmob:ref:1001000001"  # id numérico de FotMob
    assert d.arbitro.nombre == "José María Sánchez Martínez"
    assert d.arbitro.pais == "Spain"
    assert d.stats_completas is True
    assert d.avisos == []


def test_detalle_completo_stats_equipo_y_periodos(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    L, V = d.stats_local, d.stats_visitante
    assert (L.total.posesion, V.total.posesion) == (58.0, 42.0)
    assert (L.total.xg, V.total.xg) == (2.31, 1.12)
    assert (L.total.remates, V.total.remates) == (15, 9)
    assert (L.total.remates_puerta, V.total.remates_puerta) == (6, 3)
    assert (L.total.corners, V.total.corners) == (7, 4)
    assert (L.total.faltas, V.total.faltas) == (12, 14)
    # visitante: Araújo amarilla + doble amarilla (1+1) y De Jong amarilla ⇒ 2 amarillas, 1 roja
    assert (L.total.amarillas, L.total.rojas, V.total.amarillas, V.total.rojas) == (2, 0, 2, 1)
    assert L.primera_parte.corners == 3 and L.segunda_parte.corners == 4
    assert V.primera_parte.remates == 5 and V.segunda_parte.rojas == 1


def test_detalle_completo_jugadores(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    assert len(d.jugadores) == 27  # los suplentes sin minutos no aparecen en playerStats
    vini = _jug(d, "Vinícius Júnior")
    assert vini.es_local and vini.es_titular and vini.minutos == 82
    assert (vini.goles, vini.remates, vini.remates_puerta, vini.faltas_recibidas) == (1, 3, 2, 4)
    assert (vini.xg, vini.xgot) == (0.61, 0.9)
    assert vini.posicion == "DEL"
    belli = _jug(d, "Jude Bellingham")
    assert belli.asistencias == 1 and belli.minutos == 88 and belli.posicion == "MED"
    araujo = _jug(d, "Ronald Araújo")
    assert not araujo.es_local
    # amarilla + doble amarilla ⇒ 1 amarilla + 1 roja (la 2ª amarilla cuenta sólo como roja; máx. 2 tarjetas)
    assert (araujo.amarillas, araujo.rojas) == (1, 1)
    assert araujo.entradas == 3 and araujo.faltas_cometidas == 3
    rodrygo = _jug(d, "Rodrygo")
    assert rodrygo.es_titular is False and rodrygo.minutos == 20
    courtois = _jug(d, "Thibaut Courtois")
    assert courtois.posicion == "POR" and courtois.jugador.dorsal == 1
    # FotMob omite los conteos a 0: si jugó, ausente = 0 y xG/xGOT ausentes = 0.0
    assert (courtois.remates, courtois.goles, courtois.entradas, courtois.faltas_cometidas) == (0, 0, 0, 0)
    assert (courtois.xg, courtois.xgot) == (0.0, 0.0)
    assert rodrygo.faltas_recibidas == 0  # 'was_fouled' sin value
    assert _jug(d, "Federico Valverde").xgot == 0.2  # clave expected_goals_on_target_variant
    lewa = _jug(d, "Robert Lewandowski")
    assert lewa.goles == 1 and lewa.equipo_fuente_id == "fotmob:8634"
    # coherencia con los totales de equipo
    assert sum(j.remates for j in d.jugadores if j.es_local) == d.stats_local.total.remates
    assert sum(j.faltas_cometidas for j in d.jugadores if not j.es_local) == d.stats_visitante.total.faltas


def test_detalle_completo_onces(fx):
    d = parsear_detalle(fx("fotmob_match_4800001.json"))
    assert d.tipo_once == "oficial"
    local = next(o for o in d.onces if o.equipo_fuente_id == "fotmob:8633")
    assert local.tipo == "oficial" and local.formacion == "4-3-3"
    assert len(local.titulares) == 11 and len(local.jugadores) == 16
    lunin = next(j for j in local.jugadores if j.jugador.nombre == "Andriy Lunin")
    assert lunin.es_titular is False and lunin.posicion == "POR"


# =============================================================================
# Forma antigua + claves renombradas (fallback por título)
# =============================================================================
def test_detalle_forma_antigua_y_fallback_titulos(fx):
    d = parsear_detalle(fx("fotmob_match_4800005.json"), "fotmob:4800005")
    assert d.stats_completas
    L, V = d.stats_local.total, d.stats_visitante.total
    # posesión y remates totales tienen la clave renombrada -> se encuentran por título
    assert (L.posesion, V.posesion) == (41.0, 59.0)
    assert (L.remates, V.remates) == (8, 17)
    assert (L.remates_puerta, V.remates_puerta) == (2, 8)  # clave alternativa shots_on_target
    # sin claves de tarjetas en stats -> se cuentan los eventos
    assert (L.amarillas, L.rojas, V.amarillas, V.rojas) == (3, 0, 1, 0)
    # sin Periods -> no hay 1ª/2ª parte
    assert d.stats_local.primera_parte is None
    # sin evento de descanso -> 1ª parte a partir del último gol antes del 45'
    assert (d.goles_local_1p, d.goles_visitante_1p) == (0, 1)
    # penalti fallado = penalti señalado
    assert (d.penaltis_local, d.penaltis_visitante) == (1, 0)
    sow = _jug(d, "Djibril Sow")
    assert sow.faltas_recibidas == 2  # 'Was fouled' con clave desconocida -> título
    assert sow.entradas == 2  # clave tackles_won
    assert sow.remates_puerta == 1
    assert sow.posicion == "MED"
    rodrygo = _jug(d, "Rodrygo")
    assert rodrygo.es_titular is False and rodrygo.goles == 1
    once_sev = next(o for o in d.onces if o.equipo_fuente_id == "fotmob:8302")
    assert len(once_sev.titulares) == 11
    assert once_sev.jugadores[0].jugador.foto_url.endswith("1200001.png")


# =============================================================================
# Sin estadísticas y próximo
# =============================================================================
def test_detalle_sin_stats(fx):
    d = parsear_detalle(fx("fotmob_match_4800002.json"))
    assert d.estado == "finalizado"
    assert (d.goles_local, d.goles_visitante) == (1, 1)
    assert (d.goles_local_1p, d.goles_visitante_1p) == (1, 0)
    assert d.stats_local is None and d.jugadores == []
    assert d.stats_completas is False
    assert d.tipo_once == "oficial"
    assert "sin estadísticas de equipo" in d.avisos
    assert d.arbitro.fuente_id == "fotmob:ref:jesus-gil-manzano"


def test_detalle_proximo_once_previsto(fx):
    d = parsear_detalle(fx("fotmob_match_4800003.json"))
    assert d.estado == "programado"
    assert d.goles_local is None and d.goles_local_1p is None and d.penaltis_local is None
    assert d.arbitro is None
    assert d.stats_completas is False
    assert d.tipo_once == "previsto"
    assert [len(o.titulares) for o in d.onces] == [11, 11]
    assert {o.tipo for o in d.onces} == {"previsto"}


def test_solo_stats_de_equipo_no_es_completo(fx):
    data = fx("fotmob_match_4800001.json")
    data["content"]["playerStats"] = {}
    d = parsear_detalle(data)
    assert d.tiene_stats_equipo and not d.tiene_stats_jugadores
    assert d.stats_completas is False


def test_solo_stats_de_jugador_no_es_completo(fx):
    data = fx("fotmob_match_4800001.json")
    data["content"]["stats"] = {"Periods": {"All": {"stats": []}}}
    d = parsear_detalle(data)
    assert not d.tiene_stats_equipo and d.tiene_stats_jugadores
    assert d.stats_completas is False


# =============================================================================
# Robustez ante claves ausentes / renombradas
# =============================================================================
def test_prefiere_rawstats_a_stats(fx):
    data = fx("fotmob_match_4800001.json")
    for g in data["content"]["stats"]["Periods"]["All"]["stats"]:
        for s in g["stats"]:
            if s.get("key") == "expected_goals":
                s["stats"] = ["n/d", "n/d"]  # texto inservible: manda rawStats
            if s.get("key") == "corners":
                s["rawStats"] = [None, None]  # rawStats vacío: se usa stats
    d = parsear_detalle(data)
    assert (d.stats_local.total.xg, d.stats_visitante.total.xg) == (2.31, 1.12)
    assert d.stats_local.total.corners == 7


def test_clave_tiene_prioridad_sobre_titulo(fx):
    data = fx("fotmob_match_4800001.json")
    grupo = data["content"]["stats"]["Periods"]["All"]["stats"][0]["stats"]
    # Una entrada con el TÍTULO "Corners" pero clave distinta y valores falsos va primero:
    grupo.insert(0, {"title": "Corners", "key": "corners_otra_cosa", "stats": [99, 99]})
    d = parsear_detalle(data)
    assert d.stats_local.total.corners == 7


def test_renombrado_se_arregla_en_una_linea(fx, monkeypatch):
    data = fx("fotmob_match_4800001.json")
    for g in data["content"]["stats"]["Periods"]["All"]["stats"]:
        for s in g["stats"]:
            if s.get("key") == "corners":
                s["key"], s["title"] = "corner_kicks_v3", "Saques de esquina"
    assert parsear_detalle(data).stats_local.total.corners is None
    monkeypatch.setitem(MAPEO_STATS["equipo"], "corners", Mapeo(("corners", "corner_kicks_v3")))
    assert parsear_detalle(data).stats_local.total.corners == 7


def test_minutos_desde_cambios_si_falta_minutes_played(fx):
    data = fx("fotmob_match_4800001.json")
    for p in data["content"]["playerStats"].values():
        p["stats"][0]["stats"].pop("Minutes played")
    d = parsear_detalle(data)
    assert _jug(d, "Arda Güler").minutos == 70
    assert _jug(d, "Rodrygo").minutos == 20
    assert _jug(d, "Kylian Mbappé").minutos == 90


def test_tarjetas_desde_performance_events_si_no_hay_eventos(fx):
    data = fx("fotmob_match_4800001.json")
    data["content"]["matchFacts"]["events"] = None
    d = parsear_detalle(data)
    assert (_jug(d, "Ronald Araújo").amarillas, _jug(d, "Ronald Araújo").rojas) == (1, 1)
    assert _jug(d, "Aurélien Tchouaméni").amarillas == 1
    assert _jug(d, "Kylian Mbappé").amarillas == 0
    assert d.goles_local_1p is None  # sin eventos ni halfTimeScore y marcador ≠ 0-0 -> NULL
    data["content"]["matchFacts"]["halfTimeScore"] = "1 - 1"
    assert parsear_detalle(data).goles_local_1p == 1


def test_tarjetas_eventos_sin_tarjetas_completa_con_alineacion(fx):
    """Eventos presentes pero sin las tarjetas (feed recortado): no deben dejar a 0 las
    tarjetas que sí trae ``performance.events`` de la alineación."""
    data = fx("fotmob_match_4800001.json")
    ev = data["content"]["matchFacts"]["events"]
    ev["events"] = [e for e in ev["events"] if e.get("type") != "Card"]
    d = parsear_detalle(data)
    assert (_jug(d, "Ronald Araújo").amarillas, _jug(d, "Ronald Araújo").rojas) == (1, 1)
    assert _jug(d, "Aurélien Tchouaméni").amarillas == 1
    assert _jug(d, "Kylian Mbappé").amarillas == 0
    assert d.goles_local_1p == 1  # el descanso sigue saliendo de los eventos


def test_tarjetas_eventos_y_alineacion_no_se_suman_dos_veces(fx):
    data = fx("fotmob_match_4800001.json")
    d = parsear_detalle(data)  # el fixture trae las tarjetas en ambas fuentes
    assert (_jug(d, "Ronald Araújo").amarillas, _jug(d, "Ronald Araújo").rojas) == (1, 1)
    assert _jug(d, "Aurélien Tchouaméni").amarillas == 1
    assert (d.stats_local.total.amarillas, d.stats_visitante.total.rojas) == (2, 1)


def test_descanso_con_eventos_desordenados_y_newscore(fx):
    data = fx("fotmob_match_4800001.json")
    ev = data["content"]["matchFacts"]["events"]
    eventos = [e for e in ev["events"] if e.get("type") != "Half"]
    for e in eventos:  # forma alternativa del marcador acumulado
        if e.get("type") == "Goal":
            e["newScore"] = [e.pop("homeScore"), e.pop("awayScore")]
    ev["events"] = list(reversed(eventos))
    d = parsear_detalle(data)
    assert (d.goles_local_1p, d.goles_visitante_1p) == (1, 1)
    assert (d.penaltis_local, d.penaltis_visitante) == (0, 1)


def test_tarjetas_jugador_sin_eventos_ni_alineacion_usa_stats(fx):
    data = fx("fotmob_match_4800001.json")
    data["content"]["matchFacts"]["events"] = None
    data["content"].pop("lineup")
    pid = "948153"  # Tchouaméni
    data["content"]["playerStats"][pid]["stats"].append(
        {
            "title": "Discipline",
            "key": "discipline",
            "stats": {"Yellow cards": {"key": "yellow_cards", "stat": {"value": 1}}},
        }
    )
    d = parsear_detalle(data)
    t = _jug(d, "Aurélien Tchouaméni")
    assert t.amarillas == 1
    assert d.goles_local_1p is None  # sin eventos y marcador ≠ 0-0 -> desconocido
    assert d.penaltis_local is None


def test_tolera_secciones_ausentes(fx):
    data = fx("fotmob_match_4800001.json")
    for k in ("stats", "lineup", "playerStats", "matchFacts"):
        data["content"].pop(k)
    d = parsear_detalle(data)
    assert d.estado == "finalizado" and d.goles_local == 2
    assert d.arbitro is None and d.onces == [] and d.jugadores == []
    assert d.stats_completas is False


def test_tolera_basura_en_listas(fx):
    data = fx("fotmob_match_4800001.json")
    data["content"]["stats"]["Periods"]["All"]["stats"].append("basura")
    data["content"]["lineup"]["homeTeam"]["starters"].append({"sin": "id"})
    data["content"]["playerStats"]["x"] = "basura"
    data["content"]["matchFacts"]["events"]["events"].append(None)
    d = parsear_detalle(data)
    assert d.stats_completas and len(d.jugadores) == 27


def test_estado_desde_general_si_no_hay_header_status(fx):
    data = fx("fotmob_match_4800001.json")
    data["header"].pop("status")
    d = parsear_detalle(data)
    assert d.estado == "finalizado"
    assert d.fecha_utc == datetime(2026, 12, 13, 20, tzinfo=UTC)


def test_errores_estructurales(fx):
    with pytest.raises(ErrorProveedor, match="se pidió"):
        parsear_detalle(fx("fotmob_match_4800001.json"), "fotmob:1")
    data = fx("fotmob_match_4800001.json")
    data["header"]["teams"] = []
    data["general"].pop("homeTeam")
    with pytest.raises(ErrorProveedor, match="homeTeam"):
        parsear_detalle(data)
    with pytest.raises(ErrorProveedor):
        parsear_detalle({"general": {}})


def test_temporada_irreconocible_cae_a_fecha(fx):
    data = fx("fotmob_match_4800001.json")
    data["general"]["parentLeagueSeason"] = "2026"
    d = parsear_detalle(data)
    assert d.temporada == "2026-27"
    assert any("temporada no reconocida" in a for a in d.avisos)


# =============================================================================
# Mapeos sueltos
# =============================================================================
@pytest.mark.parametrize(
    ("jugador", "esperado"),
    [
        ({"positionStringShort": "GK"}, "POR"),
        ({"positionStringShort": "lwb"}, "DEF"),
        ({"positionStringShort": "CAM"}, "MED"),
        ({"positionStringShort": "ST"}, "DEL"),
        ({"usualPlayingPositionId": 0}, "POR"),
        ({"usualPlayingPositionId": 1}, "DEF"),
        ({"usualPlayingPositionId": 2}, "MED"),
        ({"usualPlayingPositionId": 3}, "DEL"),
        ({"role": "Keeper"}, "POR"),
        ({"role": {"fallback": "Midfielder"}}, "MED"),
        ({"role": "Attacker"}, "DEL"),
        ({"positionId": 11}, "POR"),
        ({"positionId": 34}, "DEF"),
        ({"positionId": 66}, "MED"),
        ({"positionId": 115}, "DEL"),
        ({"isGoalkeeper": True}, "POR"),
        ({"usualPlayingPositionId": 1, "positionStringShort": "ST", "positionId": 115}, "DEF"),
        ({"usualPosition": 3, "isGoalkeeper": False}, "DEL"),
        ({"positionId": 37, "usualPosition": 1}, "DEF"),
        ({}, None),
    ],
)
def test_mapear_posicion(jugador, esperado):
    assert mapear_posicion(jugador) == esperado


@pytest.mark.parametrize(
    ("status", "esperado"),
    [
        ({"finished": True, "started": True, "reason": {"short": "FT"}}, "finalizado"),
        ({"finished": True, "reason": {"short": "AET"}}, "finalizado"),
        ({"started": True, "finished": False, "liveTime": {"short": "55'"}}, "en_juego"),
        ({"started": False, "finished": False}, "programado"),
        ({"cancelled": True, "reason": {"short": "PP", "longKey": "postponed"}}, "aplazado"),
        ({"cancelled": True, "reason": {"short": "Can", "long": "Cancelled"}}, "cancelado"),
        ({"cancelled": False, "reason": {"short": "Ab", "longKey": "abandoned"}}, "cancelado"),
        ({"awarded": True}, "finalizado"),
        (None, "programado"),
    ],
)
def test_mapear_estado(status, esperado):
    assert mapear_estado(status) == esperado


@pytest.mark.parametrize(
    ("lineup", "empezado", "esperado"),
    [
        ({"lineupType": "predicted"}, False, "previsto"),
        ({"lineupType": "standard"}, False, "oficial"),
        ({"lineupType": "confirmed"}, False, "oficial"),
        ({"isPredicted": True}, True, "previsto"),
        ({"lineupType": "unavailable"}, True, None),
        ({}, True, "oficial"),
        ({}, False, "previsto"),
    ],
)
def test_tipo_lineup(lineup, empezado, esperado):
    assert tipo_lineup(lineup, empezado) == esperado
