from __future__ import annotations

import httpx
import pytest

from futbol_etl.config import ConfigHttp
from futbol_etl.providers.base import ErrorProveedor, NoEncontrado, Prohibido
from futbol_etl.providers.fotmob import FotmobProvider
from futbol_etl.providers.http import ClienteHttp


class Reloj:
    def __init__(self) -> None:
        self.t = 1000.0
        self.esperas: list[float] = []

    def __call__(self) -> float:
        return self.t

    def dormir(self, s: float) -> None:
        self.esperas.append(s)
        self.t += s


def cliente(handler, reloj: Reloj, **cfg) -> ClienteHttp:
    base = dict(intervalo_minimo=1.5, reintentos=3, backoff_base=2.0, backoff_max=60.0)
    base.update(cfg)
    return ClienteHttp(
        ConfigHttp(**base), transport=httpx.MockTransport(handler), dormir=reloj.dormir, reloj=reloj
    )


def test_limite_de_frecuencia():
    reloj = Reloj()
    c = cliente(lambda r: httpx.Response(200, json={"ok": 1}), reloj)
    for _ in range(3):
        assert c.get_json("https://x/api/a") == {"ok": 1}
    # primera petición sin espera; las siguientes esperan el intervalo mínimo
    assert reloj.esperas == [1.5, 1.5]


def test_reintenta_429_respetando_retry_after():
    reloj = Reloj()
    respuestas = iter([httpx.Response(429, headers={"Retry-After": "7"}), httpx.Response(200, json=[1])])
    c = cliente(lambda r: next(respuestas), reloj)
    assert c.get_json("https://x/api/a") == [1]
    assert 7.0 in reloj.esperas
    assert c.peticiones == 2


def test_reintenta_5xx_con_backoff_y_agota():
    reloj = Reloj()
    c = cliente(lambda r: httpx.Response(503), reloj, reintentos=2)
    with pytest.raises(ErrorProveedor, match="agotados"):
        c.get_json("https://x/api/a")
    assert c.peticiones == 3
    backoffs = [e for e in reloj.esperas if e != 1.5]
    assert len(backoffs) == 2 and backoffs[1] > backoffs[0] >= 2.0


def test_reintenta_errores_de_red():
    reloj = Reloj()
    estado = {"n": 0}

    def handler(r):
        estado["n"] += 1
        if estado["n"] == 1:
            raise httpx.ConnectError("caída", request=r)
        return httpx.Response(200, json={"ok": True})

    assert cliente(handler, reloj).get_json("https://x/api/a") == {"ok": True}


def test_404_y_4xx_no_se_reintentan():
    reloj = Reloj()
    c = cliente(lambda r: httpx.Response(404), reloj)
    with pytest.raises(NoEncontrado):
        c.get_json("https://x/api/a")
    c2 = cliente(lambda r: httpx.Response(403), reloj)
    with pytest.raises(Prohibido):
        c2.get_json("https://x/api/a")
    c3 = cliente(lambda r: httpx.Response(400), reloj)
    with pytest.raises(ErrorProveedor, match="no reintentable"):
        c3.get_json("https://x/api/a")
    assert c.peticiones == 1 and c2.peticiones == 1 and c3.peticiones == 1


def test_respuesta_no_json():
    c = cliente(lambda r: httpx.Response(200, text="<html>"), Reloj())
    with pytest.raises(ErrorProveedor, match="no JSON"):
        c.get_json("https://x/api/a")


def test_cabeceras_user_agent_y_extra():
    vistas = {}

    def handler(r: httpx.Request):
        vistas.update(r.headers)
        return httpx.Response(200, json={})

    c = cliente(handler, Reloj(), user_agent="prueba/1.0", cabeceras_extra={"X-Extra": "abc"})
    c.get_json("https://x/api/a", {"id": 1})
    assert vistas["user-agent"] == "prueba/1.0"
    assert vistas["x-extra"] == "abc"


def test_cache_en_disco(tmp_path):
    reloj = Reloj()
    llamadas = []

    def handler(r):
        llamadas.append(str(r.url))
        return httpx.Response(200, json={"v": len(llamadas)})

    c = cliente(handler, reloj, cache_dir=tmp_path)
    assert c.get_json("https://x/api/a", {"id": 1}) == {"v": 1}
    assert c.get_json("https://x/api/a", {"id": 1}) == {"v": 1}  # desde caché
    assert c.get_json("https://x/api/a", {"id": 2}) == {"v": 2}
    assert len(llamadas) == 2
    assert len(list(tmp_path.glob("*.json"))) == 2
    # otra instancia reutiliza la caché
    c2 = cliente(handler, reloj, cache_dir=tmp_path)
    assert c2.get_json("https://x/api/a", {"id": 1}) == {"v": 1}
    assert len(llamadas) == 2


def test_cache_caducada(tmp_path):
    llamadas = []

    def handler(r):
        llamadas.append(1)
        return httpx.Response(200, json={"v": len(llamadas)})

    c = cliente(handler, Reloj(), cache_dir=tmp_path, cache_ttl=0.000001)
    c.get_json("https://x/api/a")
    import time

    time.sleep(0.01)
    assert c.get_json("https://x/api/a") == {"v": 2}


def test_proveedor_construye_urls(fx):
    vistas: list[httpx.URL] = []

    def handler(r: httpx.Request):
        vistas.append(r.url)
        if r.url.path.endswith("/leagues"):
            return httpx.Response(200, json=fx("fotmob_league_87.json"))
        return httpx.Response(200, json=fx("fotmob_match_4800001.json"))

    cfg = ConfigHttp(intervalo_minimo=0.0, reintentos=0)
    p = FotmobProvider(cfg, "https://www.fotmob.com/api/", transport=httpx.MockTransport(handler))
    cal = p.calendario_liga("fotmob:87", "2026-27")
    det = p.detalle_partido("fotmob:4800001")
    p.cerrar()
    assert str(vistas[0]) == "https://www.fotmob.com/api/leagues?id=87&season=2026%2F2027"
    assert str(vistas[1]) == "https://www.fotmob.com/api/matchDetails?matchId=4800001"
    assert cal.temporada == "2026-27" and det.stats_completas
    with pytest.raises(ErrorProveedor, match="no pertenece"):
        p.detalle_partido("otro:1")
