"""Genera los fixtures JSON con la forma pública conocida de la API de FotMob.

La API real no es accesible desde el entorno de CI, así que los fixtures se construyen
aquí de forma determinista y se versionan. Ejecutar tras cambiar algo:

    python tests/fixtures/generar_fixtures.py

Ficheros:
* ``fotmob_league_87.json``          — calendario LaLiga 2026/2027 (``fixtures.allMatches``)
* ``fotmob_match_4800001.json``      — finalizado, stats completas, lineup forma nueva, periodos 1ª/2ª
* ``fotmob_match_4800005.json``      — finalizado, lineup forma ANTIGUA, claves renombradas (fallback por título)
* ``fotmob_match_4800002.json``      — finalizado SIN stats (stats_completas = false)
* ``fotmob_match_4800003.json``      — próximo, once PREVISTO
"""

from __future__ import annotations

import json
from pathlib import Path

DIR = Path(__file__).parent

EQUIPOS = {
    8633: ("Real Madrid", "Real Madrid"),
    8634: ("Barcelona", "Barcelona"),
    9906: ("Atletico Madrid", "Atletico"),
    8302: ("Sevilla", "Sevilla"),
    8603: ("Real Betis", "Betis"),
    10267: ("Valencia", "Valencia"),
}


def img_equipo(eid: int) -> str:
    return f"https://images.fotmob.com/image_resources/logo/teamlogo/{eid}.png"


def equipo_header(eid: int, score: int | None = None) -> dict:
    nombre, _ = EQUIPOS[eid]
    d = {
        "name": nombre,
        "id": eid,
        "imageUrl": img_equipo(eid),
        "pageUrl": f"/teams/{eid}/overview/x",
        "fifaRank": None,
    }
    if score is not None:
        d["score"] = score
    return d


# (id, nombre, dorsal, usualPlayingPositionId, positionId, código corto)
RM = [
    (192279, "Thibaut Courtois", 1, 0, 11, "GK"),
    (1068090, "Dani Carvajal", 2, 1, 32, "RB"),
    (1235463, "Éder Militão", 3, 1, 34, "CB"),
    (1013016, "Antonio Rüdiger", 22, 1, 36, "CB"),
    (761935, "Ferland Mendy", 23, 1, 38, "LB"),
    (948153, "Aurélien Tchouaméni", 14, 2, 64, "DM"),
    (1032397, "Federico Valverde", 8, 2, 66, "CM"),
    (1096353, "Jude Bellingham", 5, 2, 85, "AM"),
    (1150418, "Arda Güler", 15, 2, 82, "RM"),
    (1018424, "Vinícius Júnior", 7, 3, 87, "LW"),
    (701154, "Kylian Mbappé", 9, 3, 115, "ST"),
]
RM_SUP = [
    (1280500, "Rodrygo", 11, 3, None, "RW"),
    (1500001, "Brahim Díaz", 21, 2, None, "AM"),
    (1500002, "Dani Ceballos", 19, 2, None, "CM"),
    (1500003, "Andriy Lunin", 13, 0, None, "GK"),
    (1500004, "Raúl Asencio", 35, 1, None, "CB"),
]
BAR = [
    (1100001, "Marc-André ter Stegen", 1, 0, 11, "GK"),
    (1100002, "Jules Koundé", 23, 1, 32, "RB"),
    (1100003, "Ronald Araújo", 4, 1, 34, "CB"),
    (1100004, "Pau Cubarsí", 2, 1, 36, "CB"),
    (1100005, "Alejandro Balde", 3, 1, 38, "LB"),
    (1100006, "Frenkie de Jong", 21, 2, 64, "DM"),
    (1100007, "Pedri", 8, 2, 66, "CM"),
    (1100008, "Gavi", 6, 2, 76, "CM"),
    (1100009, "Lamine Yamal", 19, 3, 82, "RW"),
    (1100010, "Raphinha", 11, 3, 86, "LW"),
    (1100011, "Robert Lewandowski", 9, 3, 115, "ST"),
]
BAR_SUP = [
    (1100012, "Ferran Torres", 7, 3, None, "LW"),
    (1100013, "Dani Olmo", 20, 2, None, "AM"),
    (1100014, "Iñaki Peña", 13, 0, None, "GK"),
]
SEV = [
    (1200001, "Ørjan Nyland", 13, 0, 11, "GK"),
    (1200002, "José Ángel Carmona", 2, 1, 32, "RB"),
    (1200003, "Loïc Badé", 22, 1, 34, "CB"),
    (1200004, "Kike Salas", 4, 1, 36, "CB"),
    (1200005, "Adrià Pedrosa", 3, 1, 38, "LB"),
    (1200006, "Nemanja Gudelj", 6, 2, 64, "DM"),
    (1200007, "Djibril Sow", 20, 2, 66, "CM"),
    (1200008, "Saúl Ñíguez", 17, 2, 76, "CM"),
    (1200009, "Dodi Lukébakio", 11, 3, 82, "RW"),
    (1200010, "Chidera Ejuke", 21, 3, 86, "LW"),
    (1200011, "Isaac Romero", 7, 3, 115, "ST"),
]
SEV_SUP = [
    (1200012, "Juanlu Sánchez", 16, 1, None, "RB"),
    (1200013, "Rubén Vargas", 19, 3, None, "LW"),
    (1200014, "Álvaro Fernández", 1, 0, None, "GK"),
]
ATM = [
    (1300001, "Jan Oblak", 13, 0, 11, "GK"),
    (1300002, "Nahuel Molina", 16, 1, 32, "RB"),
    (1300003, "José María Giménez", 2, 1, 34, "CB"),
    (1300004, "Robin Le Normand", 24, 1, 36, "CB"),
    (1300005, "Javi Galán", 21, 1, 38, "LB"),
    (1300006, "Koke", 6, 2, 64, "DM"),
    (1300007, "Rodrigo De Paul", 5, 2, 66, "CM"),
    (1300008, "Pablo Barrios", 8, 2, 76, "CM"),
    (1300009, "Giuliano Simeone", 22, 3, 82, "RW"),
    (1300010, "Julián Álvarez", 19, 3, 104, "CF"),
    (1300011, "Antoine Griezmann", 7, 3, 115, "ST"),
]
ATM_SUP = [
    (1300012, "Ángel Correa", 10, 3, None, "ST"),
    (1300013, "Conor Gallagher", 4, 2, None, "CM"),
]


# ---------------------------------------------------------------------------
# Lineup forma NUEVA (content.lineup.homeTeam/awayTeam.starters/subs)
# ---------------------------------------------------------------------------
def jugador_nuevo(p, cambios=None, rating=None, eventos=None):
    pid, nombre, dorsal, usual, pos_id, _ = p
    nombre_p = nombre.split(" ", 1)
    d = {
        "id": pid,
        "age": 27,
        "name": nombre,
        "firstName": nombre_p[0],
        "lastName": nombre_p[-1],
        "shirtNumber": str(dorsal),
        "usualPlayingPositionId": usual,
        "countryName": "Spain",
        "countryCode": "ESP",
        "isCaptain": False,
        "horizontalLayout": {"x": 0.5, "y": 0.1, "height": 0.2, "width": 0.2},
        "verticalLayout": {"x": 0.5, "y": 0.1, "height": 0.2, "width": 0.2},
        "performance": {"rating": rating, "events": eventos or [], "substitutionEvents": cambios or []},
    }
    if pos_id is not None:
        d["positionId"] = pos_id
    return d


def lineup_nuevo(
    local_id, local_tit, local_sup, visit_id, visit_tit, visit_sup, tipo, cambios, formaciones, eventos=None
):
    eventos = eventos or {}

    def equipo(eid, tit, sup, formacion):
        return {
            "id": eid,
            "name": EQUIPOS[eid][0],
            "rating": None,
            "formation": formacion,
            "starters": [jugador_nuevo(p, cambios.get(p[0]), eventos=eventos.get(p[0])) for p in tit],
            "coach": {"id": 1, "name": "Entrenador", "primaryTeamId": eid},
            "subs": [jugador_nuevo(p, cambios.get(p[0]), eventos=eventos.get(p[0])) for p in sup],
            "unavailable": [],
            "averageStarterAge": 26.4,
            "totalStarterMarketValue": 900000000,
        }

    return {
        "matchId": 0,
        "lineupType": tipo,
        "availableFilters": ["rating", "goals"],
        "homeTeam": equipo(local_id, local_tit, local_sup, formaciones[0]),
        "awayTeam": equipo(visit_id, visit_tit, visit_sup, formaciones[1]),
    }


def cambio(t_out_in):
    t, tipo = t_out_in
    return {"time": t, "type": tipo, "reason": "Tactical"}


# ---------------------------------------------------------------------------
# playerStats
# ---------------------------------------------------------------------------
def stat(key, value, total=None, typ="integer"):
    d = {"key": key, "stat": {"value": value, "type": typ}}
    if total is not None:
        d["stat"]["total"] = total
        d["stat"]["type"] = "fractionWithPercentage"
    return d


def player_stats(p, team_id, s, claves=None, es_portero=False, omitir_ceros=False):
    """s: dict con minutos, remates, puerta, faltas, recibidas, entradas(won,total), goles, asist, xg, xgot.

    ``omitir_ceros``: como la API real, los conteos que valen 0 no aparecen (y
    ``fd=None`` produce un ``was_fouled`` sin ``value``).
    """
    claves = claves or {}
    k = lambda nombre, defecto: claves.get(nombre, defecto)  # noqa: E731
    top = {
        "FotMob rating": {"key": "rating_title", "stat": {"value": 7.1, "type": "double"}},
        "Minutes played": stat(k("minutes", "minutes_played"), s["min"]),
        "Goals": stat("goals", s.get("g", 0)),
        "Assists": stat("assists", s.get("a", 0)),
        "Total shots": stat(k("shots", "total_shots"), s.get("sh", 0)),
        "Accurate passes": stat("accurate_passes", 30, total=36),
        "Chances created": stat("chances_created", 1),
    }
    if s.get("xg") is not None:
        top["Expected goals (xG)"] = stat("expected_goals", s["xg"], typ="double")
    if s.get("xgot") is not None:
        top["Expected goals on target (xGOT)"] = stat(
            k("xgot", "expected_goals_on_target_variant"), s["xgot"], typ="double"
        )
    ataque = {
        "Shots on target": stat(k("sot", "ShotsOnTarget"), s.get("sot", 0)),
        "Touches": stat("touches", 50),
        "Was fouled": stat(k("fouled", "was_fouled"), s.get("fd", 0)),
    }
    if "fd" in s and s["fd"] is None:
        ataque["Was fouled"] = {"key": k("fouled", "was_fouled"), "stat": {"type": "integer"}}
    won, tot = s.get("tk", (0, 0))
    defensa = {
        k("tackles_title", "Tackles"): stat(k("tackles", "matchstats.headers.tackles"), won, total=tot),
        "Interceptions": stat("interceptions", 1),
        "Recoveries": stat("recoveries", 4),
    }
    duelos = {
        "Duels won": stat("duel_won", 5),
        "Fouls committed": stat(k("fouls", "fouls"), s.get("f", 0)),
    }
    grupos = [
        {"title": "Top stats", "key": "top_stats", "stats": top},
        {"title": "Attack", "key": "attack", "stats": ataque},
        {"title": "Defense", "key": "defense", "stats": defensa},
        {"title": "Duels", "key": "duels", "stats": duelos},
    ]
    if es_portero:
        grupos.insert(1, {"title": "Goalkeeping", "key": "goalkeeping", "stats": {"Saves": stat("saves", 3)}})
    if omitir_ceros:
        conteos = {
            "goals",
            "assists",
            "total_shots",
            "ShotsOnTarget",
            "was_fouled",
            "fouls",
            "matchstats.headers.tackles",
        }
        for g in grupos:
            g["stats"] = {
                t: v
                for t, v in g["stats"].items()
                if not (v.get("key") in conteos and v["stat"].get("value") == 0)
            }
    pid, nombre = p[0], p[1]
    return {
        "name": nombre,
        "id": pid,
        "optaId": f"p{pid}",
        "teamId": team_id,
        "teamName": EQUIPOS[team_id][0],
        "isGoalkeeper": es_portero,
        "shotmap": [],
        "funFacts": [],
        "stats": grupos,
    }


def team_stat(title, key, h, a, typ="text", raw=None):
    d = {
        "title": title,
        "key": key,
        "stats": [h, a],
        "type": typ,
        "highlighted": "home" if (h or 0) > (a or 0) else "away",
    }
    if raw is not None:
        d["rawStats"] = [{"value": raw[0]}, {"value": raw[1]}]
    return d


def periodo(v, claves=None, raw=False):
    """``raw=True``: añade ``rawStats`` (forma real); ``stats`` lleva el texto formateado."""
    claves = claves or {}
    k = lambda nombre, defecto: claves.get(nombre, defecto)  # noqa: E731
    top = [
        team_stat("Ball possession", k("poss", "BallPossesion"), *v["poss"], typ="graph"),
        team_stat(
            "Expected goals (xG)",
            "expected_goals",
            *[f"{x:.2f}" for x in v["xg"]],
            raw=v["xg"] if raw else None,
        ),
        team_stat("Total shots", k("shots", "total_shots"), *v["sh"]),
        team_stat("Big chances", "big_chance", 2, 1),
        team_stat(
            "Accurate passes", "accurate_passes", "455 (88%)", "320 (82%)", raw=(455, 320) if raw else None
        ),
        team_stat("Fouls committed", "fouls", *v["f"]),
        team_stat("Corners", "corners", *v["c"]),
    ]
    grupos = [
        {"title": "Top stats", "key": "top_stats", "stats": top},
        {
            "title": "Shots",
            "key": "shots",
            "stats": [
                {"title": "Shots", "key": "shots", "stats": [None, None], "type": "title"},
                team_stat("Total shots", k("shots", "total_shots"), *v["sh"]),
                team_stat("Shots on target", k("sot", "ShotsOnTarget"), *v["sot"]),
                team_stat(
                    "Shots off target", "ShotsOffTarget", v["sh"][0] - v["sot"][0], v["sh"][1] - v["sot"][1]
                ),
            ],
        },
    ]
    if "y" in v:
        grupos.append(
            {
                "title": "Discipline",
                "key": "discipline",
                "stats": [
                    team_stat("Yellow cards", "yellow_cards", *v["y"]),
                    team_stat("Red cards", "red_cards", *v["r"]),
                ],
            }
        )
    return {"stats": grupos}


def evento_gol(t, local, pid, nombre, h, a, asistente=None, penalti=False, own=False):
    d = {
        "reactKey": f"g{t}{pid}",
        "timeStr": t,
        "type": "Goal",
        "time": t,
        "overloadTime": None,
        "eventId": 1000 + t,
        "player": {"id": pid, "name": nombre, "profileUrl": f"/players/{pid}/x"},
        "homeScore": h,
        "awayScore": a,
        "nameStr": nombre,
        "isHome": local,
        "ownGoal": own or None,
        "goalDescription": "Penalty" if penalti else None,
        "goalDescriptionKey": "penalty" if penalti else None,
        "isPenaltyShootoutEvent": False,
        "newScore": [h, a],
    }
    if asistente:
        d["assistPlayerId"] = asistente[0]
        d["assistInput"] = f"assist by {asistente[1]}"
        d["assistStr"] = f"assist by {asistente[1]}"
    return d


def evento_tarjeta(t, local, pid, nombre, tarjeta):
    return {
        "reactKey": f"c{t}{pid}",
        "timeStr": t,
        "type": "Card",
        "time": t,
        "overloadTime": None,
        "player": {"id": pid, "name": nombre},
        "card": tarjeta,
        "cardDescription": None,
        "isHome": local,
        "nameStr": nombre,
        "isPenaltyShootoutEvent": False,
    }


def evento_cambio(t, local, entra, sale):
    return {
        "type": "Substitution",
        "time": t,
        "isHome": local,
        "swap": [{"name": entra[1], "id": str(entra[0])}, {"name": sale[1], "id": str(sale[0])}],
        "isPenaltyShootoutEvent": False,
    }


def evento_descanso(h, a):
    return {
        "type": "Half",
        "time": 45,
        "halfStrShort": "HT",
        "halfStrKey": "halftime_short",
        "homeScore": h,
        "awayScore": a,
    }


def status(utc, terminado, empezado, gl=None, gv=None, cancelado=False, motivo=None):
    d = {
        "utcTime": utc,
        "numberOfHomeRedCards": 0,
        "numberOfAwayRedCards": 0,
        "finished": terminado,
        "started": empezado,
        "cancelled": cancelado,
        "awarded": False,
        "whoLostOnPenalties": None,
        "whoLostOnAggregated": "",
    }
    if gl is not None:
        d["scoreStr"] = f"{gl} - {gv}"
    if terminado:
        d["reason"] = {
            "short": "FT",
            "shortKey": "fulltime_short",
            "long": "Full-Time",
            "longKey": "finished",
        }
    if motivo:
        d["reason"] = motivo
    return d


def general(mid, local, visit, utc, ronda, terminado, empezado, temporada="2026/2027"):
    return {
        "matchId": str(mid),
        "matchName": f"{EQUIPOS[local][0]}-vs-{EQUIPOS[visit][0]}",
        "matchRound": str(ronda),
        "teamColors": {"darkMode": {}, "lightMode": {}},
        "leagueId": 87,
        "leagueName": "LaLiga",
        "leagueRoundName": f"Round {ronda}",
        "parentLeagueId": 87,
        "countryCode": "ESP",
        "parentLeagueName": "LaLiga",
        "parentLeagueSeason": temporada,
        "parentLeagueTournamentId": 27233,
        "homeTeam": {"name": EQUIPOS[local][0], "id": local},
        "awayTeam": {"name": EQUIPOS[visit][0], "id": visit},
        "coverageLevel": "fullStats",
        "matchTimeUTC": "Sun, Dec 13, 2026, 20:00 UTC",
        "matchTimeUTCDate": utc,
        "started": empezado,
        "finished": terminado,
    }


def info_box(utc, arbitro=None, pais="Spain", arbitro_id=None):
    d = {
        "legInfo": None,
        "Match Date": {"utcTime": utc, "isDateCorrect": True},
        "Tournament": {
            "id": 87,
            "parentLeagueId": 87,
            "link": "/leagues/87/overview/laliga",
            "leagueName": "LaLiga",
            "roundName": "16",
        },
        "Stadium": {
            "name": "Estadio",
            "city": "Madrid",
            "country": "Spain",
            "lat": 40.45,
            "long": -3.69,
            "capacity": 81044,
        },
        "Attendance": 78012,
    }
    if arbitro:
        d["Referee"] = {
            "imgUrl": "https://images.fotmob.com/image_resources/logo/teamlogo/esp.png",
            "text": arbitro,
            "countryCode": "ESP",
            "country": pais,
        }
        if arbitro_id is not None:
            d["Referee"]["id"] = arbitro_id
    return d


# =============================================================================
# 4800001 — Real Madrid 2-1 Barcelona (completo, forma nueva)
# =============================================================================
def partido_completo() -> dict:
    mid, utc = 4800001, "2026-12-13T20:00:00.000Z"
    cambios = {
        1150418: [cambio((70, "subOut"))], 1280500: [cambio((70, "subIn"))],
        1018424: [cambio((82, "subOut"))], 1500001: [cambio((82, "subIn"))],
        1096353: [cambio((88, "subOut"))], 1500002: [cambio((88, "subIn"))],
        1100008: [cambio((75, "subOut"))], 1100012: [cambio((75, "subIn"))],
        1100010: [cambio((75, "subOut"))], 1100013: [cambio((75, "subIn"))],
    }  # fmt: skip
    eventos_lu = {
        948153: [{"type": "yellowCard"}],
        1032397: [{"type": "yellowCard"}, {"type": "assist"}],
        1096353: [{"type": "assist"}],
        1018424: [{"type": "goal"}],
        701154: [{"type": "goal"}],
        1100003: [{"type": "yellowCard"}, {"type": "yellowRedCard"}],
        1100006: [{"type": "yellowCard"}],
        1100011: [{"type": "goal"}],
    }
    lineup = lineup_nuevo(
        8633, RM, RM_SUP, 8634, BAR, BAR_SUP, "standard", cambios, ("4-3-3", "4-3-3"), eventos=eventos_lu
    )
    lineup["matchId"] = mid
    rm = {p[0]: p for p in RM + RM_SUP}
    ba = {p[0]: p for p in BAR + BAR_SUP}
    s_rm = {
        192279: dict(min=90),
        1068090: dict(min=90, sh=1, f=2, fd=1, tk=(3, 4), xg=0.03),
        1235463: dict(min=90, sh=1, f=1, tk=(2, 3), xg=0.04),
        1013016: dict(min=90, f=2, tk=(1, 2)),
        761935: dict(min=90, f=1, fd=1, tk=(2, 2)),
        948153: dict(min=90, sh=1, f=3, fd=1, tk=(4, 5), xg=0.03),
        1032397: dict(min=90, sh=2, sot=1, f=1, fd=1, tk=(2, 3), a=1, xg=0.15, xgot=0.2),
        1096353: dict(min=88, sh=2, sot=1, f=1, fd=3, tk=(1, 1), a=1, xg=0.22, xgot=0.3),
        1150418: dict(min=70, sh=1, fd=1, tk=(0, 1), xg=0.05),
        1018424: dict(min=82, sh=3, sot=2, fd=4, g=1, xg=0.61, xgot=0.9),
        701154: dict(min=90, sh=4, sot=2, f=1, fd=2, g=1, xg=1.18, xgot=1.25),
        1280500: dict(min=20, fd=None),
        1500001: dict(min=8),
        1500002: dict(min=2),
    }
    s_ba = {
        1100001: dict(min=90),
        1100002: dict(min=90, f=2, fd=1, tk=(2, 3)),
        1100003: dict(min=80, sh=1, f=3, tk=(3, 4), xg=0.08),
        1100004: dict(min=90, f=1, tk=(1, 2)),
        1100005: dict(min=90, f=1, fd=2, tk=(1, 1)),
        1100006: dict(min=90, sh=1, f=2, fd=1, tk=(2, 2), xg=0.04),
        1100007: dict(min=90, sh=1, sot=1, f=1, fd=3, tk=(1, 2), xg=0.06, xgot=0.1),
        1100008: dict(min=75, f=2, fd=1, tk=(2, 4)),
        1100009: dict(min=90, sh=2, fd=4, tk=(0, 1), xg=0.12),
        1100010: dict(min=75, sh=1, f=1, fd=1, xg=0.03),
        1100011: dict(min=90, sh=2, sot=2, f=1, fd=1, g=1, xg=0.79, xgot=0.95),
        1100012: dict(min=15, sh=1, xg=0.0),
        1100013: dict(min=15),
    }
    player_stats_ = {}
    for pid, s in s_rm.items():
        player_stats_[str(pid)] = player_stats(
            rm[pid], 8633, s, es_portero=rm[pid][3] == 0, omitir_ceros=True
        )
    for pid, s in s_ba.items():
        player_stats_[str(pid)] = player_stats(
            ba[pid], 8634, s, es_portero=ba[pid][3] == 0, omitir_ceros=True
        )

    eventos = [
        evento_gol(23, True, 1018424, "Vinícius Júnior", 1, 0, asistente=(1096353, "Jude Bellingham")),
        evento_tarjeta(30, True, 948153, "Aurélien Tchouaméni", "Yellow"),
        evento_gol(38, False, 1100011, "Robert Lewandowski", 1, 1, penalti=True),
        {"type": "AddedTime", "time": 45, "minutesAddedStr": "+2", "minutesAddedInput": 2},
        evento_descanso(1, 1),
        evento_tarjeta(50, False, 1100003, "Ronald Araújo", "Yellow"),
        evento_tarjeta(60, False, 1100006, "Frenkie de Jong", "Yellow"),
        evento_cambio(70, True, rm[1280500], rm[1150418]),
        evento_gol(71, True, 701154, "Kylian Mbappé", 2, 1, asistente=(1032397, "Federico Valverde")),
        evento_cambio(75, False, ba[1100012], ba[1100008]),
        evento_cambio(75, False, ba[1100013], ba[1100010]),
        evento_tarjeta(77, True, 1032397, "Federico Valverde", "Yellow"),
        evento_tarjeta(80, False, 1100003, "Ronald Araújo", "YellowRed"),
        evento_cambio(82, True, rm[1500001], rm[1018424]),
        evento_cambio(88, True, rm[1500002], rm[1096353]),
        {
            "type": "Half",
            "time": 90,
            "halfStrShort": "FT",
            "halfStrKey": "fulltime_short",
            "homeScore": 2,
            "awayScore": 1,
        },
    ]
    stats = {
        "Ede": None,
        "Periods": {
            "All": periodo(
                dict(
                    poss=(58, 42),
                    xg=(2.31, 1.12),
                    sh=(15, 9),
                    sot=(6, 3),
                    c=(7, 4),
                    f=(12, 14),
                    y=(2, 3),
                    r=(0, 1),
                ),
                raw=True,
            ),
            "FirstHalf": periodo(
                dict(
                    poss=(55, 45),
                    xg=(0.98, 0.91),
                    sh=(7, 5),
                    sot=(3, 2),
                    c=(3, 2),
                    f=(5, 6),
                    y=(1, 0),
                    r=(0, 0),
                ),
                raw=True,
            ),
            "SecondHalf": periodo(
                dict(
                    poss=(61, 39),
                    xg=(1.33, 0.21),
                    sh=(8, 4),
                    sot=(3, 1),
                    c=(4, 2),
                    f=(7, 8),
                    y=(1, 3),
                    r=(0, 1),
                ),
                raw=True,
            ),
        },
    }
    return {
        "general": general(mid, 8633, 8634, utc, 16, True, True),
        "header": {
            "teams": [equipo_header(8633, 2), equipo_header(8634, 1)],
            "status": status(utc, True, True, 2, 1),
            "events": {
                "homeTeamGoals": {"Vinícius Júnior": [{}], "Mbappé": [{}]},
                "awayTeamGoals": {"Lewandowski": [{}]},
            },
        },
        "nav": ["matchfacts", "stats", "lineup", "h2h"],
        "ongoing": False,
        "hasPendingVAR": False,
        "content": {
            "matchFacts": {
                "matchId": mid,
                "highlights": None,
                "playerOfTheMatch": {
                    "id": 701154,
                    "name": {"fullName": "Kylian Mbappé"},
                    "rating": {"num": "8.4"},
                },
                "events": {
                    "ongoing": False,
                    "events": eventos,
                    "eventTypes": ["Goal", "Card", "Substitution", "Half", "AddedTime"],
                },
                "infoBox": info_box(utc, "José María Sánchez Martínez", arbitro_id=1001000001),
                "teamForm": [[], []],
                "insights": [],
            },
            "liveticker": {"langs": "es,en", "teams": ["Real Madrid", "Barcelona"]},
            "superLiveTicker": None,
            "buzz": None,
            "stats": stats,
            "shotmap": {"shots": [], "Periods": {}},
            "lineup": lineup,
            "playerStats": player_stats_,
            "h2h": {"summary": [10, 5, 8], "matches": []},
            "table": None,
            "momentum": {"main": {"data": []}},
        },
        "seo": {"path": "/matches/x", "eventJSONLD": {}},
    }


# =============================================================================
# 4800005 — Sevilla 0-3 Real Madrid (lineup forma ANTIGUA, claves renombradas)
# =============================================================================
def jugador_antiguo(p, rol, on=None, off=None):
    pid, nombre, dorsal, usual, _, cod = p
    partes = nombre.split(" ", 1)
    return {
        "id": str(pid),
        "name": {"firstName": partes[0], "lastName": partes[-1], "fullName": nombre},
        "shirt": str(dorsal),
        "role": rol,
        "positionStringShort": cod,
        "usualPosition": usual,
        "timeSubbedOn": on,
        "timeSubbedOff": off,
        "isCaptain": False,
        "imageUrl": f"https://images.fotmob.com/image_resources/playerimages/{pid}.png",
    }


ROLES = {0: "Keeper", 1: "Defender", 2: "Midfielder", 3: "Attacker"}


def filas_antiguas(tit, subs_off):
    filas: dict[int, list] = {}
    for p in tit:
        off = subs_off.get(p[0])
        filas.setdefault(p[3], []).append(jugador_antiguo(p, ROLES[p[3]], None, off))
    return [filas[k] for k in sorted(filas)]


def partido_antiguo() -> dict:
    mid, utc = 4800005, "2026-12-06T17:30:00.000Z"
    sev = {p[0]: p for p in SEV + SEV_SUP}
    rm = {p[0]: p for p in RM + RM_SUP}
    lineup = {
        "lineupType": "standard",
        "usingOptaLineup": True,
        "lineup": [
            {
                "teamId": 8302,
                "teamName": "Sevilla",
                "formation": "4-3-3",
                "players": filas_antiguas(SEV, {1200009: 60, 1200011: 70}),
                "bench": [
                    jugador_antiguo(sev[1200012], "Defender", 70, None),
                    jugador_antiguo(sev[1200013], "Attacker", 60, None),
                    jugador_antiguo(sev[1200014], "Keeper", None, None),
                ],
            },
            {
                "teamId": 8633,
                "teamName": "Real Madrid",
                "formation": "4-3-3",
                "players": filas_antiguas(RM, {1150418: 65}),
                "bench": [
                    jugador_antiguo(rm[1280500], "Attacker", 65, None),
                    jugador_antiguo(rm[1500003], "Keeper", None, None),
                ],
            },
        ],
    }
    claves = {
        "xgot": "expected_goals_on_target",
        "sot": "shots_on_target",
        "fouled": "fouls_won_v2",
        "tackles": "tackles_won",
        "tackles_title": "Tackles won",
    }
    s_sev = {
        1200001: dict(min=90),
        1200002: dict(min=90, f=2, fd=1, tk=(2, 3)),
        1200003: dict(min=90, f=2, tk=(1, 2)),
        1200004: dict(min=90, f=1, tk=(2, 2), sh=1, xg=0.05),
        1200005: dict(min=90, f=1, fd=1, tk=(1, 1)),
        1200006: dict(min=90, f=3, tk=(3, 4), sh=1, xg=0.04),
        1200007: dict(min=90, f=2, fd=2, tk=(2, 3), sh=1, sot=1, xg=0.1, xgot=0.12),
        1200008: dict(min=90, f=2, fd=1, tk=(1, 2), sh=1, xg=0.06),
        1200009: dict(min=60, f=1, fd=2, sh=1, xg=0.09),
        1200010: dict(min=90, fd=3, sh=2, sot=1, xg=0.25, xgot=0.3),
        1200011: dict(min=70, f=1, fd=1, sh=1, xg=0.15),
        1200012: dict(min=20),
        1200013: dict(min=30),
    }
    s_rm = {
        192279: dict(min=90),
        1068090: dict(min=90, f=1, fd=1, tk=(2, 2)),
        1235463: dict(min=90, f=1, tk=(1, 2), sh=1, xg=0.06),
        1013016: dict(min=90, f=1, tk=(2, 3)),
        761935: dict(min=90, f=1, fd=1, tk=(1, 1)),
        948153: dict(min=90, f=2, fd=1, tk=(3, 3), sh=1, xg=0.04),
        1032397: dict(min=90, f=1, fd=2, tk=(1, 2), sh=2, sot=1, xg=0.18, xgot=0.22),
        1096353: dict(min=90, f=1, fd=2, sh=3, sot=2, g=1, xg=0.55, xgot=0.8),
        1150418: dict(min=65, fd=1, sh=1, xg=0.07),
        1018424: dict(min=90, fd=3, sh=4, sot=2, a=1, xg=0.6, xgot=0.7),
        701154: dict(min=90, f=1, fd=1, sh=4, sot=2, g=1, xg=0.95, xgot=1.1),
        1280500: dict(min=25, sh=1, sot=1, g=1, xg=0.2, xgot=0.4),
    }
    ps = {}
    for pid, s in s_sev.items():
        ps[str(pid)] = player_stats(sev[pid], 8302, s, claves=claves, es_portero=sev[pid][3] == 0)
    for pid, s in s_rm.items():
        ps[str(pid)] = player_stats(rm[pid], 8633, s, claves=claves, es_portero=rm[pid][3] == 0)
    # Forma antigua: content.stats.stats (sin Periods) y claves renombradas -> fallback por título.
    stats = {"stats": periodo(dict(poss=(41, 59), xg=(0.74, 2.65), sh=(8, 17), sot=(2, 8), c=(3, 6), f=(15, 10)),
                              claves={"poss": "possession_pct_v2", "shots": "shots_total_v2"})["stats"]}  # fmt: skip
    eventos = [
        evento_tarjeta(19, True, 1200006, "Nemanja Gudelj", "Yellow"),
        evento_gol(31, False, 701154, "Kylian Mbappé", 0, 1, asistente=(1018424, "Vinícius Júnior")),
        evento_gol(58, False, 1096353, "Jude Bellingham", 0, 2),
        evento_tarjeta(63, True, 1200003, "Loïc Badé", "Yellow"),
        evento_tarjeta(72, False, 948153, "Aurélien Tchouaméni", "Yellow"),
        evento_tarjeta(79, True, 1200008, "Saúl Ñíguez", "Yellow"),
        evento_gol(84, False, 1280500, "Rodrygo", 0, 3),
        # penalti fallado por Sevilla (cuenta como penalti señalado)
        {
            "type": "MissedPenalty",
            "time": 88,
            "isHome": True,
            "player": {"id": 1200011, "name": "Isaac Romero"},
        },
    ]
    return {
        "general": general(mid, 8302, 8633, utc, 15, True, True),
        "header": {
            "teams": [equipo_header(8302, 0), equipo_header(8633, 3)],
            "status": status(utc, True, True, 0, 3),
        },
        "content": {
            "matchFacts": {
                "matchId": mid,
                "events": {"events": eventos},
                "infoBox": info_box(utc, "José María Sánchez Martínez", arbitro_id=1001000001),
            },
            "stats": stats,
            "lineup": lineup,
            "playerStats": ps,
        },
    }


# =============================================================================
# 4800002 — Atlético 1-1 Sevilla, SIN stats de equipo ni jugadores
# =============================================================================
def partido_sin_stats() -> dict:
    mid, utc = 4800002, "2026-12-14T15:15:00.000Z"
    lineup = lineup_nuevo(9906, ATM, ATM_SUP, 8302, SEV, SEV_SUP, "standard", {}, ("4-4-2", "4-3-3"))
    lineup["matchId"] = mid
    return {
        "general": general(mid, 9906, 8302, utc, 16, True, True),
        "header": {
            "teams": [equipo_header(9906, 1), equipo_header(8302, 1)],
            "status": status(utc, True, True, 1, 1),
        },
        "content": {
            "matchFacts": {
                "matchId": mid,
                "events": {
                    "events": [
                        evento_gol(12, True, 1300010, "Julián Álvarez", 1, 0),
                        evento_descanso(1, 0),
                        evento_gol(67, False, 1200011, "Isaac Romero", 1, 1),
                    ]
                },
                "infoBox": info_box(utc, "Jesús Gil Manzano"),
            },
            "stats": None,
            "lineup": lineup,
            "playerStats": None,
        },
    }


# =============================================================================
# 4800003 — Barcelona vs Atlético (próximo, once PREVISTO)
# =============================================================================
def partido_proximo() -> dict:
    mid, utc = 4800003, "2026-12-20T20:00:00.000Z"
    lineup = lineup_nuevo(8634, BAR, [], 9906, ATM, [], "predicted", {}, ("4-3-3", "4-4-2"))
    lineup["matchId"] = mid
    return {
        "general": general(mid, 8634, 9906, utc, 17, False, False),
        "header": {"teams": [equipo_header(8634), equipo_header(9906)], "status": status(utc, False, False)},
        "content": {
            "matchFacts": {"matchId": mid, "events": None, "infoBox": info_box(utc)},
            "stats": None,
            "lineup": lineup,
            "playerStats": None,
        },
    }


# =============================================================================
# Calendario LaLiga 2026/2027
# =============================================================================
def fixture(
    mid,
    local,
    visit,
    utc,
    ronda,
    terminado=False,
    empezado=False,
    gl=None,
    gv=None,
    cancelado=False,
    motivo=None,
):
    return {
        "round": ronda,
        "roundName": ronda,
        "pageUrl": f"/matches/x/{mid}",
        "id": str(mid),
        "home": {"name": EQUIPOS[local][0], "shortName": EQUIPOS[local][1], "id": str(local)},
        "away": {"name": EQUIPOS[visit][0], "shortName": EQUIPOS[visit][1], "id": str(visit)},
        "status": status(utc, terminado, empezado, gl, gv, cancelado=cancelado, motivo=motivo),
        "notStarted": not empezado,
    }


def calendario() -> dict:
    partidos = [
        fixture(4800007, 8603, 8302, "2026-11-30T20:00:00.000Z", 14, True, True, 2, 2),
        fixture(4800005, 8302, 8633, "2026-12-06T17:30:00.000Z", 15, True, True, 0, 3),
        fixture(4800006, 10267, 8603, "2026-12-07T18:00:00.000Z", 15, False, False, cancelado=True,
                motivo={"short": "PP", "shortKey": "postponed_short", "long": "Postponed", "longKey": "postponed"}),
        fixture(4800001, 8633, 8634, "2026-12-13T20:00:00.000Z", 16, True, True, 2, 1),
        fixture(4800002, 9906, 8302, "2026-12-14T15:15:00.000Z", 16, True, True, 1, 1),
        fixture(4800003, 8634, 9906, "2026-12-20T20:00:00.000Z", 17),
        fixture(4800004, 8603, 10267, "2027-01-10T15:00:00.000Z", 18),
        {"round": 18, "id": "4800099", "home": {"name": "Valencia", "id": "10267"}, "status": {}},  # malformado
    ]  # fmt: skip
    return {
        "details": {
            "id": 87,
            "type": "league",
            "name": "LaLiga",
            "selectedSeason": "2026/2027",
            "latestSeason": "2026/2027",
            "shortName": "LaLiga",
            "country": "ESP",
            "faqJSONLD": {},
        },
        "seostr": "laliga",
        "QAData": [],
        "allAvailableSeasons": ["2026/2027", "2025/2026", "2024/2025"],
        "tabs": ["overview", "table", "fixtures", "stats"],
        "table": [],
        "overview": {"season": "2026/2027", "leagueOverviewMatches": []},
        "fixtures": {"allMatches": partidos, "firstUnplayedMatch": {"firstRoundWithUnplayedMatch": 17}},
        "stats": {},
    }


def main() -> None:
    ficheros = {
        "fotmob_league_87.json": calendario(),
        "fotmob_match_4800001.json": partido_completo(),
        "fotmob_match_4800005.json": partido_antiguo(),
        "fotmob_match_4800002.json": partido_sin_stats(),
        "fotmob_match_4800003.json": partido_proximo(),
    }
    for nombre, datos in ficheros.items():
        (DIR / nombre).write_text(json.dumps(datos, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print("escrito", nombre)


if __name__ == "__main__":
    main()
