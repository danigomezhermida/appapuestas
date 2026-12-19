"""Tests contra las respuestas REALES de FotMob recogidas en
``fixtures/fotmob_real_ejemplos.json`` (ver docs/FOTMOB_DATOS_REALES.md).

Esas muestras recortan algunas listas y les añaden un sufijo (``starters_sample``,
``allMatches_sample``, ``playerStats_sample_3_players``...). El sufijo se elimina aquí,
en el cargador del test: el parser trabaja con los nombres reales de FotMob.
"""

from __future__ import annotations

import copy
import json
import re
from typing import Any

import httpx
import pytest
from conftest import FIXTURES

from futbol_etl.config import ConfigHttp
from futbol_etl.providers.base import DesafioAntiBot, ErrorProveedor, Prohibido
from futbol_etl.providers.fotmob import (
    FotmobProvider,
    extraer_next_data,
    incremento_tarjeta,
    parsear_calendario,
    parsear_detalle,
)
from futbol_etl.transform import ContextoPartido, filas_stats_equipo, filas_stats_jugador


def _normalizar(o: Any) -> Any:
    if isinstance(o, dict):
        return {re.sub(r"_sample.*$", "", k): _normalizar(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_normalizar(x) for x in o]
    return o


_REAL = _normalizar(json.loads((FIXTURES / "fotmob_real_ejemplos.json").read_text(encoding="utf-8")))


@pytest.fixture
def real() -> dict[str, Any]:
    return copy.deepcopy(_REAL)


def _jug(d, pid: str):
    return next(j for j in d.jugadores if j.jugador.fuente_id == f"fotmob:{pid}")


# ------------------------------------------------------------------ partido real
def test_real_cabecera_y_arbitro(real):
    d = parsear_detalle(real["ejemplo_partido_finalizado"])
    assert d.fuente_id == "fotmob:5868165"
    assert d.liga_fuente_id == "fotmob:87"
    assert d.temporada == "2026-27"  # sin parentLeagueSeason: se deduce de la fecha
    assert d.estado == "finalizado"
    assert (d.local.nombre, d.visitante.nombre) == ("Espanyol", "Celta Vigo")
    assert (d.goles_local, d.goles_visitante) == (1, 1)
    # Sin eventos ni halfTimeScore: no se inventa el marcador al descanso
    assert (d.goles_local_1p, d.goles_visitante_1p) == (None, None)
    assert d.arbitro is not None
    assert d.arbitro.fuente_id == "fotmob:ref:1001069867"
    assert d.arbitro.nombre == "César Soto Grado"
    assert d.tipo_once == "oficial"
    assert d.stats_completas is True


def test_real_valores_de_control_equipo(real):
    d = parsear_detalle(real["ejemplo_partido_finalizado"])
    L, V = d.stats_local.total, d.stats_visitante.total
    assert (L.posesion, V.posesion) == (53, 47)
    assert (L.xg, V.xg) == (2.60, 1.28)
    assert (L.remates, V.remates) == (21, 13)
    assert (L.remates_puerta, V.remates_puerta) == (6, 4)
    assert (L.corners, V.corners) == (11, 7)
    assert (L.faltas, V.faltas) == (18, 13)
    assert (L.amarillas, V.amarillas) == (1, 2)
    assert (L.rojas, V.rojas) == (0, 1)
    P1, Q1 = d.stats_local.primera_parte, d.stats_visitante.primera_parte
    assert (P1.posesion, Q1.posesion) == (54, 46)
    assert (P1.remates, Q1.remates) == (11, 6)
    assert (P1.corners, Q1.corners) == (6, 5)


def test_real_valores_de_control_jugadores(real):
    d = parsear_detalle(real["ejemplo_partido_finalizado"])
    alonso = _jug(d, "196169")
    assert alonso.equipo_fuente_id == "fotmob:9910" and alonso.es_local is False
    assert alonso.es_titular is True and alonso.posicion == "DEF"
    assert alonso.minutos == 79
    assert (alonso.remates, alonso.remates_puerta, alonso.faltas_cometidas) == (4, 1, 3)
    assert (alonso.xg, alonso.xgot, alonso.entradas) == (0.10, 0.06, 2)
    assert alonso.faltas_recibidas == 0  # was_fouled con value null y jugó -> 0

    cabrera = _jug(d, "169586")
    assert cabrera.minutos == 7 and cabrera.es_titular is False
    assert cabrera.remates == 0  # total_shots ausente y jugó -> 0
    assert cabrera.faltas_recibidas == 1

    dmitrovic = _jug(d, "280818")  # stats [] -> no jugó: sin minutos ni conteos inventados
    assert dmitrovic.minutos is None and dmitrovic.remates is None


def test_real_onces_y_posiciones(real):
    d = parsear_detalle(real["ejemplo_partido_finalizado"])
    por_id = {j.jugador.fuente_id: j for o in d.onces for j in o.jugadores}
    assert {o.tipo for o in d.onces} == {"oficial"}
    assert por_id["fotmob:1184772"].posicion == "POR"  # usualPlayingPositionId 0
    assert por_id["fotmob:1279557"].posicion == "DEF"  # usual 1 aunque positionId 33
    assert por_id["fotmob:1272740"].posicion == "DEL" and por_id["fotmob:1272740"].es_titular is False
    assert por_id["fotmob:1435439"].es_titular is True


def test_real_tarjeta_desde_performance_events(real):
    """Javi Rodríguez solo tiene su amarilla en lineup.performance.events: se añade un
    playerStats sin tarjetas para él y se comprueba que la amarilla se recupera."""
    data = real["ejemplo_partido_finalizado"]
    ps = copy.deepcopy(data["content"]["playerStats"]["196169"])
    ps.update(id=1435439, name="Javi Rodríguez")
    data["content"]["playerStats"]["1435439"] = ps
    d = parsear_detalle(data)
    javi = _jug(d, "1435439")
    assert (javi.amarillas, javi.rojas) == (1, 0)
    assert _jug(d, "196169").amarillas == 0


def test_real_filas_bd(real):
    d = parsear_detalle(real["ejemplo_partido_finalizado"])
    ctx = ContextoPartido(
        partido_id=1, liga_id=1, local_id=10, visitante_id=20, temporada=d.temporada, fecha_utc=d.fecha_utc,
    )  # fmt: skip
    loc, vis = filas_stats_equipo(d, ctx)
    assert (loc["goles"], loc["goles_1p"], loc["goles_2p"]) == (1, None, None)
    assert (loc["remates_concedidos"], vis["corners_concedidos"], vis["faltas_recibidas"]) == (13, 11, 18)
    assert (loc["corners_1p"], loc["corners_2p"], vis["corners_2p"]) == (6, 5, 2)
    assert (vis["rojas"], loc["rojas_rival"]) == (1, 1)
    filas = filas_stats_jugador(d, ctx, {"fotmob:169586": 1, "fotmob:196169": 2, "fotmob:280818": 3})
    assert sorted(f["jugador_id"] for f in filas) == [1, 2]  # Dmitrović (0 minutos) no se guarda


def test_real_calendario(real):
    c = parsear_calendario(real["ejemplo_liga_LaLiga_87"], "fotmob:87")
    assert c.temporada == "2026-27"
    assert len(c.partidos) == 4
    p = next(x for x in c.partidos if x.fuente_id == "fotmob:5868168")
    assert (p.local.nombre, p.visitante.nombre) == ("Real Madrid", "Osasuna")
    assert (p.goles_local, p.goles_visitante, p.estado) == (5, 0, "finalizado")
    assert p.jornada == 16


@pytest.mark.parametrize(
    ("tipo", "esperado"),
    [
        ("Yellow", (1, 0)), ("yellowCard", (1, 0)), ("Red", (0, 1)), ("redCard", (0, 1)),
        ("YellowRed", (1, 1)), ("yellowRedCard", (1, 1)), ("SecondYellow", (1, 1)),
        ("assist", None), (None, None),
    ],
)  # fmt: skip
def test_incremento_tarjeta(tipo, esperado):
    assert incremento_tarjeta(tipo) == esperado


# ------------------------------------------------------------- respaldo HTML
def _html_next_data(page_props: dict[str, Any]) -> str:
    datos = json.dumps({"props": {"pageProps": page_props}, "page": "/x"})
    return (
        "<!DOCTYPE html><html><head><title>FotMob</title></head><body><div id='__next'></div>"
        f'<script id="__NEXT_DATA__" type="application/json">{datos}</script></body></html>'
    )


HTML_DESAFIO = (
    "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>"
    "<script src='https://challenges.cloudflare.com/turnstile/v0/api.js'></script>"
    "<div class='cf-turnstile'></div></body></html>"
)


class WebFalsa:
    """API que responde 403 y web pública que sirve HTML con ``__NEXT_DATA__``."""

    def __init__(self, real: dict[str, Any], *, api_status: int = 403, html: dict[str, str] | None = None):
        self.real = real
        self.api_status = api_status
        self.html = html or {}
        self.rutas: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.rutas.append(str(request.url))
        ruta = request.url.path
        if ruta.startswith("/api/"):
            return httpx.Response(self.api_status, json={"error": "forbidden"})
        if ruta in self.html:
            return httpx.Response(200, text=self.html[ruta], headers={"content-type": "text/html"})
        return httpx.Response(404, text="not found")

    def proveedor(self, **kw: Any) -> FotmobProvider:
        cfg = ConfigHttp(intervalo_minimo=0.0, reintentos=1, backoff_base=0.0, backoff_max=0.0)
        return FotmobProvider(cfg, "https://www.fotmob.com/api", transport=httpx.MockTransport(self), **kw)


def test_respaldo_html_liga_y_partido(real):
    liga, partido = real["ejemplo_liga_LaLiga_87"], real["ejemplo_partido_finalizado"]
    liga["fixtures"]["allMatches"].append(
        {
            "id": "5868165", "pageUrl": "/matches/espanyol-vs-celta-vigo/abc123#5868165", "round": "16",
            "home": {"id": "8558", "name": "Espanyol"}, "away": {"id": "9910", "name": "Celta Vigo"},
            "status": {"utcTime": "2026-12-14T20:00:00Z", "finished": True, "started": True, "scoreStr": "1 - 1"},
        }
    )  # fmt: skip
    web = WebFalsa(
        real,
        html={
            "/leagues/87/overview/laliga": _html_next_data(liga),
            # la página del partido trae los datos dentro de pageProps.fallback
            "/matches/espanyol-vs-celta-vigo/abc123": _html_next_data(
                {"fallback": {"match-5868165": partido}, "otra": 1}
            ),
        },
    )
    with web.proveedor() as prov:
        cal = prov.calendario_liga("fotmob:87")
        assert len(cal.partidos) == 5
        d = prov.detalle_partido("fotmob:5868165")
    assert d.arbitro.fuente_id == "fotmob:ref:1001069867"
    assert d.stats_local.total.remates == 21
    # Se pidió primero la API (403), después /match/<id> (aquí sin página) y por último la
    # página del cruce SIN el fragmento '#...' (que nunca llega al servidor) y con ?matchId=
    assert any("/api/matchDetails" in r for r in web.rutas)
    assert any(r.endswith("/match/5868165") for r in web.rutas)
    assert web.rutas[-1] == "https://www.fotmob.com/matches/espanyol-vs-celta-vigo/abc123?matchId=5868165"


def test_respaldo_html_partido_sin_pageurl_usa_ruta_generica(real):
    web = WebFalsa(real, html={"/match/5868165": _html_next_data(real["ejemplo_partido_finalizado"])})
    with web.proveedor() as prov:
        d = prov.detalle_partido("fotmob:5868165")
    assert (d.goles_local, d.goles_visitante) == (1, 1)


def test_respaldo_html_desafio_antibot_se_abandona(real, caplog):
    web = WebFalsa(real, html={"/match/5868165": HTML_DESAFIO})
    with web.proveedor() as prov, pytest.raises(DesafioAntiBot):
        prov.detalle_partido("fotmob:5868165")
    # una sola petición a la API y una a la web: nada de reintentos ni de "resolver" el desafío
    assert len(web.rutas) == 2


def test_respaldo_html_desactivado(real):
    web = WebFalsa(real, html={"/match/5868165": _html_next_data(real["ejemplo_partido_finalizado"])})
    with web.proveedor(respaldo_html=False) as prov, pytest.raises(Prohibido):
        prov.detalle_partido("fotmob:5868165")
    assert len(web.rutas) == 1


def test_respaldo_html_ambos_fallan(real):
    web = WebFalsa(real)  # API 403 y la página no existe (404)
    with web.proveedor() as prov, pytest.raises(ErrorProveedor, match="respaldo HTML"):
        prov.detalle_partido("fotmob:5868165")


def test_respaldo_no_se_usa_con_errores_5xx(real):
    web = WebFalsa(real, api_status=503, html={"/match/5868165": "<html></html>"})
    with web.proveedor() as prov, pytest.raises(ErrorProveedor):
        prov.detalle_partido("fotmob:5868165")
    assert all("/api/" in r for r in web.rutas)


def test_extraer_next_data_casos(real):
    partido = real["ejemplo_partido_finalizado"]
    es_partido = lambda d: "general" in d  # noqa: E731
    assert extraer_next_data(_html_next_data(partido), es_partido)["general"]["matchId"] == "5868165"
    assert extraer_next_data(_html_next_data({"fallback": {"k": partido}}), es_partido) is not None
    with pytest.raises(DesafioAntiBot):
        extraer_next_data(HTML_DESAFIO, es_partido)
    with pytest.raises(ErrorProveedor, match="no contiene"):
        extraer_next_data("<html><body>hola</body></html>", es_partido)
    with pytest.raises(ErrorProveedor, match="JSON"):
        extraer_next_data('<script id="__NEXT_DATA__">{no json</script>', es_partido)
    with pytest.raises(ErrorProveedor, match="reconocibles"):
        extraer_next_data(_html_next_data({"nada": 1}), es_partido)


# ---------------------------------------------------------------------------
# Partido completo descargado EN VIVO de FotMob (19/12/2026, página /match/5868165,
# recortado a general/header/content.{matchFacts,stats,playerStats,lineup}).
# Fija el comportamiento con datos reales completos, no recortados.
# ---------------------------------------------------------------------------

_LIVE = json.loads((FIXTURES / "fotmob_live_match_5868165.json").read_text(encoding="utf-8"))


def test_live_partido_completo():
    d = parsear_detalle(copy.deepcopy(_LIVE), "fotmob:5868165")
    assert (d.local.nombre, d.visitante.nombre) == ("Espanyol", "Celta Vigo")
    assert (d.goles_local, d.goles_visitante) == (1, 1)
    assert (d.goles_local_1p, d.goles_visitante_1p) == (1, 0)  # de los eventos reales
    assert d.arbitro.fuente_id == "fotmob:ref:1001069867"
    assert len(d.jugadores) == 46 and sum(j.es_titular for j in d.jugadores) == 22
    L, V = d.stats_local.total, d.stats_visitante.total
    assert (L.remates, V.remates, L.corners, V.corners) == (21, 13, 11, 7)


def test_live_doble_amarilla_cuenta_maximo_dos_tarjetas():
    """Aleix Febas: amarilla + segunda amarilla (YellowRed) ⇒ 1 amarilla + 1 roja.

    FotMob da al Celta yellow_cards=3 (omite la primera amarilla del expulsado) mientras sus
    jugadores suman 4 amarillas: el total de equipo debe ser coherente con sus jugadores.
    """
    d = parsear_detalle(copy.deepcopy(_LIVE), "fotmob:5868165")
    tarj = {j.jugador.nombre: (j.amarillas, j.rojas) for j in d.jugadores if j.amarillas or j.rojas}
    assert tarj["Aleix Febas"] == (1, 1)
    assert all(a <= 1 and r <= 1 for a, r in tarj.values())
    L, V = d.stats_local.total, d.stats_visitante.total
    for st, local in ((L, True), (V, False)):
        suyos = [j for j in d.jugadores if j.es_local is local]
        assert st.amarillas == sum(j.amarillas for j in suyos)
        assert st.rojas == sum(j.rojas for j in suyos)
    assert (L.amarillas, L.rojas, V.amarillas, V.rojas) == (2, 0, 4, 1)
