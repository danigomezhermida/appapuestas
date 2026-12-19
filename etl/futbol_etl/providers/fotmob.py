"""Proveedor FotMob.

AVISO IMPORTANTE: FotMob **no ofrece una API pública oficial**. Los endpoints JSON que
usa su web (``/api/leagues``, ``/api/matchDetails``) pueden cambiar sin aviso y su uso
está sujeto a los términos y condiciones de FotMob, que deben respetarse (uso personal,
volumen bajo, sin redistribución masiva). Este módulo NO implementa ninguna técnica para
eludir protecciones (firmas de petición, rotación de IPs, resolución de desafíos…): sólo
permite añadir cabeceras mediante ``FOTMOB_EXTRA_HEADERS``. La interfaz ``DataProvider``
existe precisamente para poder sustituir esta fuente por un feed con licencia sin tocar
el esquema SQL ni el frontend.

Respaldo HTML (docs/FOTMOB_DATOS_REALES.md): si la API responde 401/403/404 se hace un
GET normal de la página pública equivalente y se lee el JSON embebido en
``<script id="__NEXT_DATA__">``. Si llega una página de desafío (Cloudflare Turnstile) se
registra y se abandona ese elemento; nunca se intenta resolver. Se desactiva con
``FOTMOB_RESPALDO_HTML=0``.

El parser es defensivo: toda clave puede faltar o cambiar de nombre. Las estadísticas se
buscan primero por *clave* y después por *título* usando una única tabla
(``MAPEO_STATS``), de modo que un renombrado en FotMob se arregla con una línea.
Reglas derivadas del JSON real: docs/FOTMOB_DATOS_REALES.md.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Iterable, Iterator, Mapping
from dataclasses import dataclass, field
from typing import Any, TypeVar

import httpx

from futbol_etl.config import Config, ConfigHttp
from futbol_etl.logs import get_logger
from futbol_etl.providers.base import (
    ArbitroRef,
    CalendarioLiga,
    DataProvider,
    DesafioAntiBot,
    DetallePartido,
    EquipoRef,
    ErrorProveedor,
    JugadorOnce,
    JugadorRef,
    NoEncontrado,
    OnceEquipo,
    PartidoCalendario,
    Posicion,
    Prohibido,
    StatsEquipoPartido,
    StatsEquipoPeriodo,
    StatsJugadorPartido,
)
from futbol_etl.providers.http import ClienteHttp
from futbol_etl.utils import (
    a_entero,
    a_numero,
    normalizar_temporada,
    parsear_fecha_utc,
    slugify,
    temporada_a_larga,
    temporada_por_fecha,
)

log = get_logger(__name__)

PREFIJO = "fotmob"
DURACION_PARTIDO = 90
T = TypeVar("T")


# =============================================================================
# Tabla única de mapeo de estadísticas: campo neutral -> (claves FotMob, títulos)
# Se busca por clave (en orden) y, si no aparece, por título (sin distinguir mayúsculas).
# =============================================================================
@dataclass(frozen=True)
class Mapeo:
    claves: tuple[str, ...]
    titulos: tuple[str, ...] = ()


MAPEO_STATS: dict[str, dict[str, Mapeo]] = {
    # content.stats.Periods.{All,FirstHalf,SecondHalf}.stats[].stats[]
    #   -> {key, title, stats: [local, visitante], rawStats: [{value}, {value}]}
    "equipo": {
        "posesion": Mapeo(
            ("BallPossesion", "ball_possession", "possession"), ("Ball possession", "Possession")
        ),
        "xg": Mapeo(
            ("expected_goals", "expected_goals_xg", "xg"), ("Expected goals (xG)", "Expected goals", "xG")
        ),
        "remates": Mapeo(("total_shots", "TotalShots", "shots_total"), ("Total shots",)),
        "remates_puerta": Mapeo(("ShotsOnTarget", "shots_on_target", "on_target"), ("Shots on target",)),
        "corners": Mapeo(("corners", "Corners", "corner_kicks"), ("Corners", "Corner kicks")),
        "faltas": Mapeo(("fouls", "fouls_committed", "Fouls"), ("Fouls committed", "Fouls")),
        "amarillas": Mapeo(("yellow_cards", "YellowCards"), ("Yellow cards",)),
        "rojas": Mapeo(("red_cards", "RedCards"), ("Red cards",)),
    },
    # content.playerStats[<id>].stats[].stats{<título>: {key, stat: {value, total?, type}}}
    "jugador": {
        "minutos": Mapeo(("minutes_played", "mins_played"), ("Minutes played", "Minutes")),
        "remates": Mapeo(("total_shots", "shots"), ("Total shots",)),
        "remates_puerta": Mapeo(("ShotsOnTarget", "shots_on_target"), ("Shots on target",)),
        "faltas_cometidas": Mapeo(("fouls", "fouls_committed"), ("Fouls committed",)),
        "faltas_recibidas": Mapeo(("was_fouled", "fouls_won", "fouled"), ("Was fouled", "Fouls won")),
        "entradas": Mapeo(
            ("matchstats.headers.tackles", "tackles", "tackles_won", "won_tackles"),
            ("Tackles", "Tackles won"),
        ),
        "goles": Mapeo(("goals",), ("Goals",)),
        "asistencias": Mapeo(("assists",), ("Assists",)),
        "xg": Mapeo(("expected_goals", "xg"), ("Expected goals (xG)", "xG")),
        # xGOT de jugador: 'expected_goals_on_target_variant' (la clave sin sufijo es la del equipo)
        "xgot": Mapeo(
            ("expected_goals_on_target_variant", "expected_goals_on_target", "xgot"),
            ("Expected goals on target (xGOT)", "xGOT"),
        ),
        "amarillas": Mapeo(("yellow_cards", "yellow_card"), ("Yellow cards", "Yellow card")),
        "rojas": Mapeo(("red_cards", "red_card"), ("Red cards", "Red card")),
    },
}

# Conteos que FotMob OMITE cuando valen 0 (o da con value null): si el jugador jugó
# (minutos > 0) se rellenan con 0. Docs: FOTMOB_DATOS_REALES.md "Stats de jugador".
CONTEOS_JUGADOR = (
    "remates", "remates_puerta", "faltas_cometidas", "faltas_recibidas", "entradas",
    "goles", "asistencias", "amarillas", "rojas",
)  # fmt: skip

# Slugs de las páginas públicas de liga (para el respaldo HTML); se actualizan con
# details.seopath cuando la API responde.
SEOPATH_LIGAS: dict[str, str] = {
    "47": "premier-league",
    "87": "laliga",
    "55": "serie-a",
    "54": "bundesliga",
    "53": "ligue-1",
    "48": "championship",
    "140": "laliga2",
}

# Posiciones ---------------------------------------------------------------------
_POS_USUAL: dict[int, Posicion] = {0: "POR", 1: "DEF", 2: "MED", 3: "DEL"}
_POS_ROL: dict[str, Posicion] = {
    "keeper": "POR", "goalkeeper": "POR", "gk": "POR", "portero": "POR",
    "defender": "DEF", "defence": "DEF", "defense": "DEF",
    "midfielder": "MED", "midfield": "MED",
    "attacker": "DEL", "forward": "DEL", "striker": "DEL",
}  # fmt: skip
_POS_CODIGO: dict[str, Posicion] = {
    "GK": "POR", "G": "POR",
    "CB": "DEF", "LB": "DEF", "RB": "DEF", "LWB": "DEF", "RWB": "DEF", "SW": "DEF", "DF": "DEF", "D": "DEF",
    "LCB": "DEF", "RCB": "DEF",
    "DM": "MED", "CDM": "MED", "CM": "MED", "LM": "MED", "RM": "MED", "AM": "MED", "CAM": "MED", "MF": "MED",
    "LDM": "MED", "RDM": "MED", "LCM": "MED", "RCM": "MED", "LAM": "MED", "RAM": "MED", "M": "MED",
    "ST": "DEL", "CF": "DEL", "LW": "DEL", "RW": "DEL", "FW": "DEL", "SS": "DEL", "LF": "DEL", "RF": "DEL",
    "F": "DEL", "LS": "DEL", "RS": "DEL",
}  # fmt: skip


def mapear_posicion(j: Mapping[str, Any] | None, es_portero: bool | None = None) -> Posicion | None:
    """FotMob → ``POR | DEF | MED | DEL``.

    Orden: posición habitual (``usualPlayingPositionId`` / ``usualPosition``, 0-3) →
    ``isGoalkeeper`` → código corto (``positionStringShort``) → rol textual →
    ``positionId`` (código de casilla; heurística por decenas, sólo si falta lo demás).
    """
    j = j or {}
    for k in ("usualPlayingPositionId", "usualPosition"):
        v = j.get(k)
        if isinstance(v, int | str) and not isinstance(v, bool) and str(v).isdigit() and int(v) in _POS_USUAL:
            return _POS_USUAL[int(v)]
    if es_portero or j.get("isGoalkeeper") is True:
        return "POR"
    for k in ("positionStringShort", "positionShort", "position"):
        v = j.get(k)
        if isinstance(v, str) and v.strip().upper() in _POS_CODIGO:
            return _POS_CODIGO[v.strip().upper()]
    for k in ("role", "positionLabel", "position", "role_key"):
        v = j.get(k)
        if isinstance(v, dict):
            v = v.get("fallback") or v.get("label") or v.get("key")
        if isinstance(v, str):
            txt = v.strip().lower()
            for clave, pos in _POS_ROL.items():
                if clave in txt:
                    return pos
    pid = j.get("positionId")
    if isinstance(pid, int | str) and not isinstance(pid, bool) and str(pid).isdigit():
        n = int(pid)
        if n < 20:
            return "POR"
        if n < 60:
            return "DEF"
        if n < 90:
            return "MED"
        return "DEL"
    return None


# =============================================================================
# Helpers genéricos
# =============================================================================
def _get(d: Any, *ruta: str | int, defecto: Any = None) -> Any:
    """Acceso anidado tolerante: ``_get(d, 'content', 'stats', 'Periods')``."""
    actual = d
    for paso in ruta:
        if isinstance(actual, Mapping):
            actual = actual.get(paso)
        elif isinstance(actual, list) and isinstance(paso, int):
            actual = actual[paso] if -len(actual) <= paso < len(actual) else None
        else:
            return defecto
        if actual is None:
            return defecto
    return actual


def _lista(v: Any) -> list:
    return v if isinstance(v, list) else []


def _nombre(v: Any) -> str | None:
    if isinstance(v, str):
        return v.strip() or None
    if isinstance(v, Mapping):
        for k in ("fullName", "name", "longName", "shortName"):
            if isinstance(v.get(k), str) and v[k].strip():
                return v[k].strip()
        partes = [v.get("firstName"), v.get("lastName")]
        txt = " ".join(p for p in partes if isinstance(p, str) and p)
        return txt or None
    return None


def _id(v: Any) -> str | None:
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    txt = str(v).strip()
    return txt or None


def _norm(txt: Any) -> str:
    return str(txt or "").strip().lower()


# =============================================================================
# Estado del partido
# =============================================================================
_CLAVES_APLAZADO = ("postpon", "aplaz", "pst")
_CLAVES_CANCELADO = ("cancel", "abandon", "suspend")


def mapear_estado(status: Mapping[str, Any] | None) -> str:
    status = status or {}
    reason = status.get("reason") or {}
    if isinstance(reason, str):
        reason = {"short": reason}
    textos = " ".join(_norm(reason.get(k)) for k in ("short", "shortKey", "long", "longKey"))
    corto = _norm(reason.get("short"))
    aplazado = corto in ("pp", "pst", "post") or any(k in textos for k in _CLAVES_APLAZADO)
    if status.get("cancelled") is True:
        return "aplazado" if aplazado else "cancelado"
    if aplazado:
        return "aplazado"
    if corto in ("ab", "abd", "can", "canc") or any(k in textos for k in _CLAVES_CANCELADO):
        return "cancelado"
    if status.get("finished") is True or status.get("awarded") is True:
        return "finalizado"
    if status.get("started") is True or status.get("ongoing") is True or status.get("liveTime"):
        return "en_juego"
    return "programado"


def _marcador(valor: Any) -> tuple[int | None, int | None]:
    """``"2 - 1"`` | ``[2, 1]`` | ``{"home": 2, "away": 1}`` → ``(2, 1)``."""
    if isinstance(valor, str) and "-" in valor:
        a, _, b = valor.partition("-")
        return a_entero(a), a_entero(b)
    if isinstance(valor, list | tuple) and len(valor) == 2:
        return a_entero(valor[0]), a_entero(valor[1])
    if isinstance(valor, Mapping):
        for kh, ka in (("home", "away"), ("homeScore", "awayScore"), ("local", "visitante")):
            if kh in valor and ka in valor:
                return a_entero(valor[kh]), a_entero(valor[ka])
    return None, None


# =============================================================================
# Calendario de liga
# =============================================================================
def _partidos_liga(data: Mapping[str, Any]) -> list[Mapping[str, Any]]:
    for ruta in (
        ("fixtures", "allMatches"),
        ("matches", "allMatches"),
        ("fixtures", "allFixtures", "fixtures"),
        ("overview", "leagueOverviewMatches"),
    ):
        v = _get(data, *ruta)
        if isinstance(v, list) and v:
            return v
    for k in ("fixtures", "matches"):
        if isinstance(data.get(k), list):
            return data[k]
    return []


def _equipo_calendario(e: Mapping[str, Any] | None) -> EquipoRef | None:
    e = e or {}
    eid = _id(e.get("id"))
    nombre = _nombre(e.get("name")) or _nombre(e)
    if not eid or not nombre:
        return None
    corto = e.get("shortName") if isinstance(e.get("shortName"), str) else None
    escudo = e.get("imageUrl") if isinstance(e.get("imageUrl"), str) else None
    return EquipoRef(f"{PREFIJO}:{eid}", nombre, corto, escudo)


def parsear_calendario(
    data: Mapping[str, Any], liga_fuente_id: str, temporada_pedida: str | None = None
) -> CalendarioLiga:
    if not isinstance(data, Mapping):
        raise ErrorProveedor("calendario de liga: respuesta no es un objeto JSON")
    detalles = data.get("details") or {}
    temporadas: list[str] = []
    for t in _lista(data.get("allAvailableSeasons")):
        try:
            temporadas.append(normalizar_temporada(t))
        except ValueError:
            continue
    temporada: str | None = None
    for candidato in (
        detalles.get("selectedSeason"),
        data.get("selectedSeason"),
        detalles.get("latestSeason"),
    ):
        if candidato:
            try:
                temporada = normalizar_temporada(candidato)
                break
            except ValueError:
                continue
    if temporada_pedida:
        pedida = normalizar_temporada(temporada_pedida)
        if temporada and temporada != pedida:
            log.warning("temporada_distinta", liga=liga_fuente_id, pedida=pedida, recibida=temporada)
        temporada = temporada or pedida
    partidos: list[PartidoCalendario] = []
    descartados = 0
    for m in _partidos_liga(data):
        if not isinstance(m, Mapping):
            descartados += 1
            continue
        mid = _id(m.get("id"))
        local = _equipo_calendario(m.get("home"))
        visitante = _equipo_calendario(m.get("away"))
        status = m.get("status") or {}
        fecha = parsear_fecha_utc(status.get("utcTime") or m.get("utcTime") or m.get("time"))
        if not mid or not local or not visitante or not fecha or local.fuente_id == visitante.fuente_id:
            descartados += 1
            continue
        estado = mapear_estado(status)
        gl, gv = _marcador(status.get("scoreStr"))
        if gl is None and isinstance(m.get("home"), Mapping):
            gl, gv = a_entero(m["home"].get("score")), a_entero((m.get("away") or {}).get("score"))
        jornada = a_entero(m.get("round") if m.get("round") is not None else m.get("roundName"))
        partidos.append(
            PartidoCalendario(
                fuente_id=f"{PREFIJO}:{mid}",
                temporada=temporada or temporada_por_fecha(fecha),
                fecha_utc=fecha,
                estado=estado,  # type: ignore[arg-type]
                local=local,
                visitante=visitante,
                jornada=jornada,
                goles_local=gl if estado in ("finalizado", "en_juego") else None,
                goles_visitante=gv if estado in ("finalizado", "en_juego") else None,
            )
        )
    if descartados:
        log.warning("calendario_partidos_descartados", liga=liga_fuente_id, descartados=descartados)
    if temporada is None:
        temporada = partidos[0].temporada if partidos else temporada_por_fecha()
    return CalendarioLiga(
        liga_fuente_id=liga_fuente_id,
        temporada=temporada,
        partidos=partidos,
        temporadas_disponibles=temporadas,
        nombre_liga=detalles.get("name") if isinstance(detalles.get("name"), str) else None,
    )


# =============================================================================
# Estadísticas de equipo
# =============================================================================
def _valores_item(s: Mapping[str, Any]) -> Any:
    """Par [local, visitante]: ``rawStats[i].value`` si existe (numérico), si no ``stats``."""
    raw = s.get("rawStats")
    if isinstance(raw, list) and len(raw) == 2:
        vals = [r.get("value") if isinstance(r, Mapping) else r for r in raw]
        if any(v is not None for v in vals):
            return vals
    return s.get("stats")


def _iter_stats_equipo(grupos: Any) -> Iterator[Mapping[str, Any]]:
    """Recorre ``[{title,key,stats:[{title,key,stats:[h,a]}]}]`` a cualquier profundidad.

    Ignora las cabeceras (``type == "title"`` o valores nulos).
    """
    for g in _lista(grupos):
        if not isinstance(g, Mapping):
            continue
        sub = g.get("stats")
        if isinstance(sub, list) and len(sub) == 2 and not any(isinstance(x, Mapping) for x in sub):
            vals = _valores_item(g)
            if (
                _norm(g.get("type")) != "title"
                and isinstance(vals, list)
                and any(x is not None for x in vals)
            ):
                yield g
        elif isinstance(sub, list):
            yield from _iter_stats_equipo(sub)


def _buscar(entradas: Iterable[tuple[str, str, Any]], mapeo: Mapeo) -> tuple[Any, bool]:
    """Busca primero por clave (en el orden del mapeo) y luego por título.

    Ante claves repetidas (p. ej. en ``top_stats`` y en ``shots``) gana la primera.
    Devuelve ``(valor, encontrado)``.
    """
    por_clave: dict[str, Any] = {}
    por_titulo: dict[str, Any] = {}
    for clave, titulo, valor in entradas:
        if clave:
            por_clave.setdefault(clave, valor)
            por_clave.setdefault(clave.lower(), valor)
        if titulo:
            por_titulo.setdefault(titulo.strip().lower(), valor)
    for c in mapeo.claves:
        if c in por_clave:
            return por_clave[c], True
        if c.lower() in por_clave:
            return por_clave[c.lower()], True
    for t in mapeo.titulos:
        if t.lower() in por_titulo:
            return por_titulo[t.lower()], True
    return None, False


def _stats_periodo(grupos: Any) -> tuple[StatsEquipoPeriodo, StatsEquipoPeriodo] | None:
    entradas = [
        (str(s.get("key") or ""), str(s.get("title") or ""), _valores_item(s))
        for s in _iter_stats_equipo(grupos)
    ]
    if not entradas:
        return None
    local, visit = StatsEquipoPeriodo(), StatsEquipoPeriodo()
    for campo, mapeo in MAPEO_STATS["equipo"].items():
        par, ok = _buscar(entradas, mapeo)
        if not ok or not isinstance(par, list) or len(par) != 2:
            continue
        conv = a_numero if campo in ("posesion", "xg") else a_entero
        setattr(local, campo, conv(par[0]))
        setattr(visit, campo, conv(par[1]))
    if local.vacio() and visit.vacio():
        return None
    return local, visit


def parsear_stats_equipo(
    content: Mapping[str, Any],
) -> tuple[StatsEquipoPartido | None, StatsEquipoPartido | None]:
    stats = content.get("stats") if isinstance(content, Mapping) else None
    if not isinstance(stats, Mapping):
        return None, None
    periodos = stats.get("Periods") or stats.get("periods")
    if not isinstance(periodos, Mapping):
        # forma antigua: content.stats.stats = grupos del partido completo
        periodos = {"All": {"stats": stats.get("stats")}}
    total = _stats_periodo(_get(periodos, "All", "stats"))
    if total is None:
        return None, None
    p1 = _stats_periodo(_get(periodos, "FirstHalf", "stats"))
    p2 = _stats_periodo(_get(periodos, "SecondHalf", "stats"))
    local = StatsEquipoPartido(total[0], p1[0] if p1 else None, p2[0] if p2 else None)
    visit = StatsEquipoPartido(total[1], p1[1] if p1 else None, p2[1] if p2 else None)
    return local, visit


# =============================================================================
# Tarjetas, eventos (goles, penaltis, descanso)
# =============================================================================
def incremento_tarjeta(tipo: Any) -> tuple[int, int] | None:
    """``(amarillas, rojas)`` que suma una tarjeta.

    Una segunda amarilla (``YellowRed``) devuelve ``(1, 1)``: si la fuente no trae la primera
    amarilla por separado, el jugador queda igualmente con 1 amarilla + 1 roja. El tope por
    jugador lo aplica :func:`normalizar_tarjetas_jugador` (docs/CONTRACTS.md §4).
    """
    t = _norm(tipo).replace("_", "").replace(" ", "").replace("-", "")
    if not t:
        return None
    if any(
        k in t for k in ("yellowred", "redyellow", "secondyellow", "2ndyellow", "twoyellow", "doubleyellow")
    ):
        return (1, 1)
    if "red" in t:
        return (0, 1)
    if "yellow" in t:
        return (1, 0)
    return None


def normalizar_tarjetas_jugador(t: list[int]) -> list[int]:
    """Convención de casas de apuestas (docs/CONTRACTS.md §4): como máximo 1 amarilla y 1 roja
    por jugador. La segunda amarilla cuenta sólo como roja: amarilla + doble amarilla ⇒ (1, 1),
    es decir, 2 tarjetas, nunca 3."""
    return [min(t[0], 1), min(t[1], 1)]


def _eventos(content: Mapping[str, Any]) -> list[Mapping[str, Any]] | None:
    ev = _get(content, "matchFacts", "events")
    if isinstance(ev, Mapping):
        ev = ev.get("events")
    if isinstance(ev, list):
        return [e for e in ev if isinstance(e, Mapping)]
    return None


def _id_jugador_evento(e: Mapping[str, Any]) -> str | None:
    return _id(_get(e, "player", "id")) or _id(e.get("playerId"))


def _es_tanda(e: Mapping[str, Any]) -> bool:
    return bool(e.get("isPenaltyShootoutEvent")) or _norm(e.get("type")) in ("penaltyshootout",)


def _tarjeta_evento(e: Mapping[str, Any]) -> tuple[int, int] | None:
    tipo = _norm(e.get("type"))
    if tipo == "card":
        return incremento_tarjeta(e.get("card") or e.get("cardType"))
    if "card" in tipo:
        return incremento_tarjeta(tipo)
    return None


def _es_penalti(e: Mapping[str, Any]) -> bool:
    txt = " ".join(
        _norm(e.get(k)) for k in ("goalDescription", "goalDescriptionKey", "situation", "shotType")
    )
    return "penalty" in txt or bool(e.get("isPenalty"))


def _marcador_evento(e: Mapping[str, Any]) -> tuple[int | None, int | None]:
    """Marcador acumulado tras un evento: ``homeScore/awayScore`` o ``newScore [h, a]``."""
    h, a = a_entero(e.get("homeScore")), a_entero(e.get("awayScore"))
    if h is None or a is None:
        h, a = _marcador(e.get("newScore"))
    return h, a


def _tiempo(e: Mapping[str, Any]) -> int | None:
    return a_entero(e.get("time") if e.get("time") is not None else e.get("timeStr"))


@dataclass
class ResumenEventos:
    goles_1p: tuple[int, int] | None
    penaltis: tuple[int, int]
    tarjetas_equipo: tuple[tuple[int, int], tuple[int, int]]  # (amarillas, rojas) local / visitante
    tarjetas_jugador: dict[str, list[int]]  # id -> [amarillas, rojas]
    goles_jugador: dict[str, int]
    asistencias_jugador: dict[str, int]


def resumir_eventos(
    eventos: list[Mapping[str, Any]], goles_finales: tuple[int | None, int | None]
) -> ResumenEventos:
    """Resume ``content.matchFacts.events.events``.

    Marcador al descanso: evento ``Half`` con ``HT``; si no, el marcador acumulado
    (``homeScore/awayScore``, que ya contempla goles en propia) del último gol con
    minuto ≤ 45 (+ añadido). Sin goles antes del descanso y con goles después → 0-0.
    """
    goles_1p: tuple[int, int] | None = None
    ultimo_gol_1p: tuple[int, int] | None = None
    hubo_gol = False
    pen = [0, 0]
    tarj = [[0, 0], [0, 0]]
    tj: dict[str, list[int]] = {}
    gj: dict[str, int] = {}
    aj: dict[str, int] = {}
    for e in eventos:
        tipo = _norm(e.get("type"))
        lado = 0 if e.get("isHome") is True else 1
        if tipo == "half" and _norm(e.get("halfStrShort") or e.get("halfStrKey")) in ("ht", "halftime_short"):
            h, a = _marcador_evento(e)
            if h is not None and a is not None:
                goles_1p = (h, a)
            continue
        if _es_tanda(e):
            continue
        if tipo == "goal":
            hubo_gol = True
            t = _tiempo(e)
            h, a = _marcador_evento(e)
            if t is not None and t <= 45 and h is not None and a is not None:
                # marcador acumulado (monótono): el máximo es el del descanso aunque los
                # eventos no lleguen ordenados
                ultimo_gol_1p = (
                    (max(h, ultimo_gol_1p[0]), max(a, ultimo_gol_1p[1])) if ultimo_gol_1p else (h, a)
                )
            if _es_penalti(e):
                pen[lado] += 1
            pid = _id_jugador_evento(e)
            if pid and not e.get("ownGoal"):
                gj[pid] = gj.get(pid, 0) + 1
            asist = _id(e.get("assistPlayerId")) or _id(_get(e, "assist", "id"))
            if asist and not e.get("ownGoal"):
                aj[asist] = aj.get(asist, 0) + 1
        elif tipo in ("missedpenalty", "penaltymissed", "missed_penalty"):
            pen[lado] += 1
        else:
            inc = _tarjeta_evento(e)
            if inc:
                tarj[lado][0] += inc[0]
                tarj[lado][1] += inc[1]
                pid = _id_jugador_evento(e)
                if pid:
                    acc = tj.setdefault(pid, [0, 0])
                    acc[0] += inc[0]
                    acc[1] += inc[1]
    if goles_1p is None:
        if ultimo_gol_1p is not None:
            goles_1p = ultimo_gol_1p
        elif hubo_gol or goles_finales == (0, 0):
            goles_1p = (0, 0)
    return ResumenEventos(
        goles_1p=goles_1p,
        penaltis=(pen[0], pen[1]),
        tarjetas_equipo=((tarj[0][0], tarj[0][1]), (tarj[1][0], tarj[1][1])),
        tarjetas_jugador=tj,
        goles_jugador=gj,
        asistencias_jugador=aj,
    )


# =============================================================================
# Alineaciones
# =============================================================================
@dataclass
class _JugadorLineup:
    id: str
    nombre: str
    equipo_id: str
    es_local: bool
    es_titular: bool
    posicion: Posicion | None
    dorsal: int | None
    minutos_estimados: int | None
    foto_url: str | None = None
    tarjetas: list[int] = field(default_factory=lambda: [0, 0])  # de performance.events


def tipo_lineup(lineup: Mapping[str, Any], partido_empezado: bool) -> str | None:
    """``'previsto'`` | ``'oficial'`` | ``None`` (sin alineación utilizable)."""
    lt = _norm(lineup.get("lineupType") or lineup.get("type"))
    if lineup.get("isPredicted") is True or "predict" in lt:
        return "previsto"
    if "unavailable" in lt or lt == "none":
        return None
    if lt in ("standard", "confirmed", "official", "lineup", "starting", "startingxi"):
        return "oficial"
    return "oficial" if partido_empezado else "previsto"


def _minutos_desde_cambios(j: Mapping[str, Any], es_titular: bool) -> int | None:
    entra: int | None = 0 if es_titular else None
    sale: int | None = None
    for ev in _lista(_get(j, "performance", "substitutionEvents")):
        if not isinstance(ev, Mapping):
            continue
        t = a_entero(ev.get("time"))
        tipo = _norm(ev.get("type"))
        if t is None:
            continue
        if tipo in ("subin", "sub_in", "in"):
            entra = t
        elif tipo in ("subout", "sub_out", "out"):
            sale = t
    if j.get("timeSubbedOn") is not None:
        entra = a_entero(j.get("timeSubbedOn"))
    if j.get("timeSubbedOff") is not None:
        sale = a_entero(j.get("timeSubbedOff"))
    if j.get("minutesPlayed") is not None:
        return a_entero(j.get("minutesPlayed"))
    if entra is None:
        return 0
    fin = sale if sale is not None else DURACION_PARTIDO
    return max(0, min(fin, DURACION_PARTIDO) - entra)


def _tarjetas_performance(j: Mapping[str, Any]) -> list[int]:
    """Tarjetas de ``performance.events[]`` (``yellowCard``, ``redCard``, ``yellowRedCard``…)."""
    acc = [0, 0]
    for ev in _lista(_get(j, "performance", "events")):
        if isinstance(ev, Mapping) and "card" in _norm(ev.get("type")):
            inc = incremento_tarjeta(ev.get("type"))
            if inc:
                acc[0] += inc[0]
                acc[1] += inc[1]
    return acc


def _jugadores_equipo_lineup(eq: Mapping[str, Any], es_local: bool, equipo_id: str) -> list[_JugadorLineup]:
    salida: list[_JugadorLineup] = []
    titulares = eq.get("starters")
    if titulares is None and eq.get("players") is not None:  # forma antigua: filas de la pizarra
        titulares = [
            p for fila in _lista(eq.get("players")) for p in (fila if isinstance(fila, list) else [fila])
        ]
    suplentes = eq.get("subs") if eq.get("subs") is not None else eq.get("bench")
    for lista, titular in ((titulares, True), (suplentes, False)):
        for j in _lista(lista):
            if not isinstance(j, Mapping):
                continue
            jid = _id(j.get("id"))
            nombre = _nombre(j.get("name")) or _nombre(j)
            if not jid or not nombre:
                continue
            salida.append(
                _JugadorLineup(
                    id=jid,
                    nombre=nombre,
                    equipo_id=equipo_id,
                    es_local=es_local,
                    es_titular=titular,
                    posicion=mapear_posicion(j),
                    dorsal=a_entero(
                        j.get("shirtNumber") if j.get("shirtNumber") is not None else j.get("shirt")
                    ),
                    minutos_estimados=_minutos_desde_cambios(j, titular),
                    foto_url=j.get("imageUrl") if isinstance(j.get("imageUrl"), str) else None,
                    tarjetas=_tarjetas_performance(j),
                )
            )
    return salida


def parsear_lineup(
    content: Mapping[str, Any], id_local: str, id_visitante: str, partido_empezado: bool
) -> tuple[str | None, dict[str, str | None], list[_JugadorLineup]]:
    """Devuelve ``(tipo, formaciones{equipo_id: formacion}, jugadores)``."""
    lineup = content.get("lineup") if isinstance(content, Mapping) else None
    if not isinstance(lineup, Mapping):
        return None, {}, []
    tipo = tipo_lineup(lineup, partido_empezado)
    equipos: list[tuple[Mapping[str, Any], bool, str]] = []
    if isinstance(lineup.get("homeTeam"), Mapping) or isinstance(lineup.get("awayTeam"), Mapping):
        for clave, es_local, eid in (("homeTeam", True, id_local), ("awayTeam", False, id_visitante)):
            eq = lineup.get(clave)
            if isinstance(eq, Mapping):
                equipos.append((eq, es_local, _id(eq.get("id")) or eid))
    elif isinstance(lineup.get("lineup"), list):  # forma antigua
        for i, eq in enumerate(lineup["lineup"][:2]):
            if not isinstance(eq, Mapping):
                continue
            eid = _id(eq.get("teamId")) or (id_local if i == 0 else id_visitante)
            equipos.append((eq, eid == id_local, eid))
    formaciones: dict[str, str | None] = {}
    jugadores: list[_JugadorLineup] = []
    for eq, es_local, eid in equipos:
        formaciones[eid] = eq.get("formation") if isinstance(eq.get("formation"), str) else None
        jugadores.extend(_jugadores_equipo_lineup(eq, es_local, eid))
    if tipo is None or not any(j.es_titular for j in jugadores):
        return None, formaciones, jugadores
    return tipo, formaciones, jugadores


# =============================================================================
# Estadísticas de jugador
# =============================================================================
def _entradas_jugador(p: Mapping[str, Any]) -> list[tuple[str, str, Any]]:
    """Aplana ``stats[].stats`` (dict título→{key, stat:{value}} o lista) a (clave, título, valor)."""
    salida: list[tuple[str, str, Any]] = []
    for grupo in _lista(p.get("stats")):
        if not isinstance(grupo, Mapping):
            continue
        sub = grupo.get("stats")
        items: list[tuple[str, Any]] = []
        if isinstance(sub, Mapping):
            items = list(sub.items())
        elif isinstance(sub, list):
            items = [(str(x.get("title") or ""), x) for x in sub if isinstance(x, Mapping)]
        for titulo, v in items:
            if not isinstance(v, Mapping):
                salida.append(("", str(titulo), v))
                continue
            valor = v.get("stat") if "stat" in v else v.get("value")
            if isinstance(valor, Mapping):
                valor = valor.get("value")
            salida.append((str(v.get("key") or ""), str(v.get("title") or titulo), valor))
    return salida


def _jugadores_player_stats(content: Mapping[str, Any]) -> list[Mapping[str, Any]] | None:
    ps = content.get("playerStats") if isinstance(content, Mapping) else None
    if isinstance(ps, Mapping):
        return [v for v in ps.values() if isinstance(v, Mapping)]
    if isinstance(ps, list):
        return [v for v in ps if isinstance(v, Mapping)]
    return None


# =============================================================================
# Detalle de partido
# =============================================================================
def _arbitro(content: Mapping[str, Any]) -> ArbitroRef | None:
    """``infoBox.Referee {text, country, id}`` → ``fotmob:ref:<id>`` (slug del nombre si no hay id)."""
    ref = _get(content, "matchFacts", "infoBox", "Referee") or _get(
        content, "matchFacts", "infoBox", "referee"
    )
    nombre = _nombre(ref.get("text") or ref.get("name") if isinstance(ref, Mapping) else ref)
    if not nombre:
        return None
    rid = _id(ref.get("id")) if isinstance(ref, Mapping) else None
    clave = rid if rid and rid.isdigit() else slugify(nombre)
    if not clave:
        return None
    pais = ref.get("country") if isinstance(ref, Mapping) and isinstance(ref.get("country"), str) else None
    return ArbitroRef(f"{PREFIJO}:ref:{clave}", nombre, pais)


def parsear_detalle(data: Mapping[str, Any], partido_fuente_id: str | None = None) -> DetallePartido:
    if not isinstance(data, Mapping):
        raise ErrorProveedor("matchDetails: respuesta no es un objeto JSON")
    general = data.get("general") or {}
    header = data.get("header") or {}
    content = data.get("content") or {}
    if not isinstance(content, Mapping):
        content = {}
    avisos: list[str] = []

    mid = _id(general.get("matchId")) or _id(_get(content, "matchFacts", "matchId"))
    if partido_fuente_id:
        esperado = partido_fuente_id.split(":", 1)[-1]
        if mid and mid != esperado:
            raise ErrorProveedor(f"matchDetails devolvió el partido {mid}, se pidió {esperado}")
        mid = mid or esperado
    if not mid:
        raise ErrorProveedor("matchDetails sin matchId")

    # --- equipos (header.teams[0] = local, [1] = visitante)
    equipos_header = _lista(header.get("teams"))
    refs: list[EquipoRef] = []
    for i, clave in enumerate(("homeTeam", "awayTeam")):
        h = equipos_header[i] if i < len(equipos_header) and isinstance(equipos_header[i], Mapping) else {}
        g = general.get(clave) or {}
        eid = _id(h.get("id")) or _id(g.get("id"))
        nombre = _nombre(h.get("name")) or _nombre(g.get("name"))
        if not eid or not nombre:
            raise ErrorProveedor(f"partido {mid}: falta el equipo {clave}")
        corto = h.get("shortName") or g.get("shortName")
        refs.append(
            EquipoRef(
                f"{PREFIJO}:{eid}",
                nombre,
                corto if isinstance(corto, str) else None,
                h.get("imageUrl") if isinstance(h.get("imageUrl"), str) else None,
            )
        )
    local, visitante = refs
    id_local, id_visit = local.fuente_id.split(":", 1)[1], visitante.fuente_id.split(":", 1)[1]

    # --- estado, fecha, temporada (header.status completado con general.started/finished)
    status: dict[str, Any] = {k: general[k] for k in ("started", "finished") if k in general}
    if isinstance(header.get("status"), Mapping):
        status.update({k: v for k, v in header["status"].items() if v is not None})
    estado = mapear_estado(status)
    fecha = parsear_fecha_utc(status.get("utcTime") or general.get("matchTimeUTCDate"))
    if fecha is None:
        raise ErrorProveedor(f"partido {mid}: sin fecha")
    temporada = None
    for cand in (general.get("parentLeagueSeason"), general.get("season"), general.get("leagueSeason")):
        if cand:
            try:
                temporada = normalizar_temporada(cand)
                break
            except ValueError:
                avisos.append(f"temporada no reconocida: {cand!r}")
    # Sin temporada en el JSON (habitual): regla por fecha. En BD manda la del calendario.
    temporada = temporada or temporada_por_fecha(fecha)
    liga = _id(general.get("parentLeagueId")) or _id(general.get("leagueId"))
    jornada = a_entero(general.get("matchRound"))

    # --- marcador
    gl, gv = a_entero(_get(equipos_header, 0, "score")), a_entero(_get(equipos_header, 1, "score"))
    if gl is None or gv is None:
        gl, gv = _marcador(status.get("scoreStr"))
    if estado not in ("finalizado", "en_juego"):
        gl = gv = None

    eventos = _eventos(content)
    resumen = resumir_eventos(eventos, (gl, gv)) if eventos is not None else None
    g1l = g1v = None
    if estado == "finalizado":
        if resumen and resumen.goles_1p:
            g1l, g1v = resumen.goles_1p
        else:
            g1l, g1v = _marcador(_get(content, "matchFacts", "halfTimeScore"))
            if (g1l is None or g1v is None) and gl == 0 and gv == 0:
                g1l = g1v = 0
        # sin forma fiable de saberlo -> NULL (no se inventa)

    arbitro = _arbitro(content)

    # --- alineaciones
    empezado = estado in ("en_juego", "finalizado")
    tipo_once, formaciones, lineup = parsear_lineup(content, id_local, id_visit, empezado)
    por_id_lineup = {j.id: j for j in lineup}

    # --- tarjetas: eventos del partido + performance.events de la alineación. Las dos
    # fuentes describen las mismas tarjetas, pero cualquiera puede venir incompleta (eventos
    # sin tarjetas, alineación recortada): se combina por máximo, jugador a jugador.
    tarjetas_jugador: dict[str, list[int]] | None = None
    tarjetas_equipo: tuple[tuple[int, int], tuple[int, int]] | None = None
    if resumen is not None:
        tarjetas_jugador = {k: list(v) for k, v in resumen.tarjetas_jugador.items()}
        tarjetas_equipo = resumen.tarjetas_equipo
    if lineup and estado == "finalizado":
        tarjetas_jugador = tarjetas_jugador if tarjetas_jugador is not None else {}
        por_lado = [[0, 0], [0, 0]]
        for j in lineup:
            lado = por_lado[0 if j.es_local else 1]
            lado[0] += j.tarjetas[0]
            lado[1] += j.tarjetas[1]
            if any(j.tarjetas):
                acc = tarjetas_jugador.setdefault(j.id, [0, 0])
                acc[0], acc[1] = max(acc[0], j.tarjetas[0]), max(acc[1], j.tarjetas[1])
        de_lineup = ((por_lado[0][0], por_lado[0][1]), (por_lado[1][0], por_lado[1][1]))
        if tarjetas_equipo is None:
            tarjetas_equipo = de_lineup
        else:
            tarjetas_equipo = tuple(  # type: ignore[assignment]
                (max(ev[0], lu[0]), max(ev[1], lu[1]))
                for ev, lu in zip(tarjetas_equipo, de_lineup, strict=True)
            )
    if tarjetas_jugador:
        # Tope por jugador: máx. 1 amarilla + 1 roja (docs/CONTRACTS.md §4).
        tarjetas_jugador = {k: normalizar_tarjetas_jugador(v) for k, v in tarjetas_jugador.items()}

    # --- stats equipo
    stats_local, stats_visit = parsear_stats_equipo(content)
    if estado == "finalizado" and stats_local is None:
        avisos.append("sin estadísticas de equipo")
    if tarjetas_equipo and stats_local and stats_visit:
        for st, (am, ro) in (
            (stats_local.total, tarjetas_equipo[0]),
            (stats_visit.total, tarjetas_equipo[1]),
        ):
            if st.amarillas is None:
                st.amarillas = am
            if st.rojas is None:
                st.rojas = ro

    # --- stats jugador
    jugadores: list[StatsJugadorPartido] = []
    crudos = _jugadores_player_stats(content)
    if crudos is None and estado == "finalizado":
        avisos.append("sin estadísticas de jugadores")
    for p in crudos or []:
        pid = _id(p.get("id"))
        nombre = _nombre(p.get("name")) or (por_id_lineup[pid].nombre if pid in por_id_lineup else None)
        if not pid or not nombre:
            continue
        lu = por_id_lineup.get(pid)
        team = _id(p.get("teamId"))
        if team not in (id_local, id_visit):
            team = lu.equipo_id if lu else None
        if team not in (id_local, id_visit):
            avisos.append(f"jugador {pid} sin equipo reconocible")
            continue
        entradas = _entradas_jugador(p)
        valores: dict[str, Any] = {}
        for campo, mapeo in MAPEO_STATS["jugador"].items():
            v, ok = _buscar(entradas, mapeo)
            if ok:
                valores[campo] = a_numero(v) if campo in ("xg", "xgot") else a_entero(v)
        minutos = valores.get("minutos")
        if minutos is None and lu is not None:
            minutos = lu.minutos_estimados
        if minutos is not None:
            minutos = max(0, min(130, minutos))
        es_titular: bool | None = lu.es_titular if lu else None
        if es_titular is None and minutos is not None:
            # Sin alineación: heurística documentada (titular si jugó ≥ 45 min).
            es_titular = minutos >= 45
        if tarjetas_jugador is not None:
            valores["amarillas"], valores["rojas"] = tarjetas_jugador.get(pid, [0, 0])
        if resumen is not None:
            if valores.get("goles") is None:
                valores["goles"] = resumen.goles_jugador.get(pid, 0)
            if valores.get("asistencias") is None:
                valores["asistencias"] = resumen.asistencias_jugador.get(pid, 0)
        if minutos:
            # FotMob omite las stats a 0 (o da value null): si jugó, ausente = 0.
            for campo in CONTEOS_JUGADOR:
                if valores.get(campo) is None:
                    valores[campo] = 0
            for campo in ("xg", "xgot"):
                if valores.get(campo) is None:
                    valores[campo] = 0.0
        posicion = (lu.posicion if lu else None) or mapear_posicion(p, p.get("isGoalkeeper") is True)
        jugadores.append(
            StatsJugadorPartido(
                jugador=JugadorRef(
                    fuente_id=f"{PREFIJO}:{pid}",
                    nombre=nombre,
                    posicion=posicion,
                    dorsal=lu.dorsal if lu else a_entero(p.get("shirtNumber")),
                    foto_url=lu.foto_url if lu else None,
                ),
                equipo_fuente_id=f"{PREFIJO}:{team}",
                es_local=team == id_local,
                es_titular=es_titular,
                minutos=minutos,
                posicion=posicion,
                remates=valores.get("remates"),
                remates_puerta=valores.get("remates_puerta"),
                faltas_cometidas=valores.get("faltas_cometidas"),
                faltas_recibidas=valores.get("faltas_recibidas"),
                entradas=valores.get("entradas"),
                amarillas=valores.get("amarillas"),
                rojas=valores.get("rojas"),
                goles=valores.get("goles"),
                asistencias=valores.get("asistencias"),
                xg=valores.get("xg"),
                xgot=valores.get("xgot"),
            )
        )

    # --- tarjetas de equipo = suma de sus jugadores que jugaron (convención de casas de
    # apuestas: no cuentan las de entrenadores ni suplentes sin minutos). Comprobado en vivo:
    # ``yellow_cards`` de FotMob incluye la amarilla a un entrenador (Bordalás, 5868011) y a
    # veces omite la 1ª amarilla de un expulsado por doble amarilla (Febas, 5868165).
    if tarjetas_jugador is not None and stats_local and stats_visit and jugadores:
        for st, es_loc in ((stats_local.total, True), (stats_visit.total, False)):
            suyos = [j for j in jugadores if j.es_local is es_loc and (j.minutos or 0) > 0]
            if len(suyos) >= 11:  # plantilla completa; si no (datos recortados), dato de FotMob
                st.amarillas = sum(j.amarillas or 0 for j in suyos)
                st.rojas = sum(j.rojas or 0 for j in suyos)

    onces: list[OnceEquipo] = []
    if tipo_once:
        for eid in (id_local, id_visit):
            js = [
                JugadorOnce(
                    JugadorRef(f"{PREFIJO}:{j.id}", j.nombre, j.posicion, j.dorsal, j.foto_url),
                    j.es_titular,
                    j.posicion,
                )
                for j in lineup
                if j.equipo_id == eid
            ]
            if js:
                onces.append(OnceEquipo(f"{PREFIJO}:{eid}", tipo_once, js, formaciones.get(eid)))  # type: ignore[arg-type]

    penl, penv = resumen.penaltis if (resumen and estado == "finalizado") else (None, None)
    return DetallePartido(
        fuente_id=f"{PREFIJO}:{mid}",
        liga_fuente_id=f"{PREFIJO}:{liga}" if liga else None,
        temporada=temporada,
        fecha_utc=fecha,
        estado=estado,  # type: ignore[arg-type]
        local=local,
        visitante=visitante,
        jornada=jornada,
        goles_local=gl,
        goles_visitante=gv,
        goles_local_1p=g1l,
        goles_visitante_1p=g1v,
        penaltis_local=penl,
        penaltis_visitante=penv,
        arbitro=arbitro,
        stats_local=stats_local,
        stats_visitante=stats_visit,
        jugadores=jugadores,
        onces=onces,
        avisos=avisos,
    )


# =============================================================================
# Respaldo HTML: JSON de <script id="__NEXT_DATA__">
# =============================================================================
_RE_NEXT_DATA = re.compile(
    r"<script[^>]*\bid=[\"']__NEXT_DATA__[\"'][^>]*>(.*?)</script>", re.DOTALL | re.IGNORECASE
)
_MARCAS_DESAFIO = ("challenges.cloudflare.com", "cf-turnstile", "turnstile", "cf-chl", "just a moment")


def extraer_next_data(html: str, es_valido: Callable[[Mapping[str, Any]], bool]) -> Mapping[str, Any]:
    """Devuelve el primer objeto de ``props.pageProps`` (o ``pageProps.fallback``) que cumple
    ``es_valido``. Lanza ``DesafioAntiBot`` si la página es un desafío (no se resuelve)."""
    m = _RE_NEXT_DATA.search(html or "")
    if not m:
        bajo = (html or "")[:20000].lower()
        if any(marca in bajo for marca in _MARCAS_DESAFIO):
            raise DesafioAntiBot(
                "página de desafío anti-bot (Turnstile): se abandona sin intentar resolverla"
            )
        raise ErrorProveedor("la página no contiene __NEXT_DATA__")
    try:
        datos = json.loads(m.group(1))
    except json.JSONDecodeError as e:
        raise ErrorProveedor("__NEXT_DATA__ no es JSON válido") from e
    page = _get(datos, "props", "pageProps") or {}
    candidatos: list[Any] = [page]
    fallback = page.get("fallback") if isinstance(page, Mapping) else None
    if isinstance(fallback, Mapping):
        candidatos.extend(fallback.values())
    for c in candidatos:
        if isinstance(c, Mapping) and es_valido(c):
            return c
    raise ErrorProveedor("__NEXT_DATA__ sin datos reconocibles")


def _parece_liga(d: Mapping[str, Any]) -> bool:
    return isinstance(d.get("details"), Mapping) or isinstance(d.get("fixtures"), Mapping | list)


def _parece_partido(d: Mapping[str, Any]) -> bool:
    return isinstance(d.get("general"), Mapping) and ("header" in d or "content" in d)


# =============================================================================
# Proveedor
# =============================================================================
class FotmobProvider(DataProvider):
    nombre = PREFIJO

    def __init__(
        self,
        config_http: ConfigHttp | None = None,
        base_url: str = "https://www.fotmob.com/api",
        *,
        web_url: str | None = None,
        respaldo_html: bool = True,
        transport: httpx.BaseTransport | None = None,
        cliente: ClienteHttp | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.web_url = (web_url or re.sub(r"/api/?$", "", self.base_url)).rstrip("/")
        self.respaldo_html = respaldo_html
        self.http = cliente or ClienteHttp(config_http or ConfigHttp(), transport=transport)
        self._page_urls: dict[str, str] = {}
        self._seopaths: dict[str, str] = dict(SEOPATH_LIGAS)

    @classmethod
    def desde_config(cls, config: Config) -> FotmobProvider:
        return cls(
            config.http,
            config.fotmob_base_url,
            web_url=config.fotmob_web_url,
            respaldo_html=config.fotmob_respaldo_html,
        )

    # ------------------------------------------------------------ utilidades
    def _con_respaldo(self, recurso: str, api: Callable[[], T], html: Callable[[], T]) -> T:
        try:
            return api()
        except (Prohibido, NoEncontrado) as e:
            if not self.respaldo_html:
                raise
            log.warning("api_fallo_respaldo_html", recurso=recurso, error=str(e))
            try:
                return html()
            except DesafioAntiBot as e2:
                log.warning("desafio_antibot_abandonado", recurso=recurso, error=str(e2))
                raise
            except ErrorProveedor as e2:
                raise ErrorProveedor(f"{recurso}: API ({e}) y respaldo HTML ({e2}) fallaron") from e2

    def _recordar(self, datos: Mapping[str, Any], liga_id: str) -> None:
        seo = _get(datos, "details", "seopath")
        if isinstance(seo, str) and seo:
            self._seopaths[liga_id] = seo
        for m in _partidos_liga(datos):
            if isinstance(m, Mapping) and isinstance(m.get("pageUrl"), str) and _id(m.get("id")):
                self._page_urls[_id(m.get("id"))] = m["pageUrl"]  # type: ignore[index]

    # ------------------------------------------------------------- interfaz
    def calendario_liga(self, liga_fuente_id: str, temporada: str | None = None) -> CalendarioLiga:
        lid = self.id_externo(liga_fuente_id)
        params: dict[str, str] = {"id": lid}
        if temporada:
            params["season"] = temporada_a_larga(temporada)

        def api() -> Mapping[str, Any]:
            return self.http.get_json(f"{self.base_url}/leagues", params)

        def html() -> Mapping[str, Any]:
            url = f"{self.web_url}/leagues/{lid}/overview/{self._seopaths.get(lid, '')}".rstrip("/")
            extra = {"season": params["season"]} if "season" in params else None
            return extraer_next_data(self.http.get_texto(url, extra), _parece_liga)

        datos = self._con_respaldo(f"liga {lid}", api, html)
        if isinstance(datos, Mapping):
            self._recordar(datos, lid)
        return parsear_calendario(datos, liga_fuente_id, temporada)

    def detalle_partido(self, partido_fuente_id: str) -> DetallePartido:
        mid = self.id_externo(partido_fuente_id)

        def api() -> Mapping[str, Any]:
            return self.http.get_json(f"{self.base_url}/matchDetails", {"matchId": mid})

        def html() -> Mapping[str, Any]:
            # El id del partido en ``pageUrl`` va tras '#', que nunca llega al servidor: sin él,
            # ``/matches/<cruce>/<código>`` sirve el último/próximo partido entre esos equipos
            # (otro partido). ``/match/<id>`` sí lleva el id; la página del cruce con
            # ``?matchId=`` queda como segunda opción. Sólo se acepta el partido pedido.
            candidatos = [(f"{self.web_url}/match/{mid}", None)]
            ruta = self._page_urls.get(mid)
            if ruta:
                candidatos.append((f"{self.web_url}{ruta.split('#', 1)[0]}", {"matchId": mid}))
            ultimo: Exception | None = None
            for url, extra in candidatos:
                try:
                    datos = extraer_next_data(self.http.get_texto(url, extra), _parece_partido)
                except DesafioAntiBot:
                    raise
                except ErrorProveedor as e:
                    ultimo = e
                    continue
                general = datos.get("general") if isinstance(datos, Mapping) else None
                if isinstance(general, Mapping) and _id(general.get("matchId")) == mid:
                    return datos
                ultimo = ErrorProveedor(
                    f"{url} sirvió el partido {general and general.get('matchId')}, se pidió {mid}"
                )
            raise ultimo or ErrorProveedor(f"partido {mid}: sin página HTML válida")

        datos = self._con_respaldo(f"partido {mid}", api, html)
        detalle = parsear_detalle(datos, partido_fuente_id)
        for aviso in detalle.avisos:
            log.info("aviso_parser", partido=partido_fuente_id, aviso=aviso)
        return detalle

    def cerrar(self) -> None:
        self.http.cerrar()
