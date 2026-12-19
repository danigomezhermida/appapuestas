from __future__ import annotations

import copy
import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).parent))

from futbol_etl.config import ConfigHttp
from futbol_etl.providers.fotmob import FotmobProvider

FIXTURES = Path(__file__).parent / "fixtures"


def cargar(nombre: str) -> dict[str, Any]:
    return json.loads((FIXTURES / nombre).read_text(encoding="utf-8"))


@pytest.fixture
def fx() -> Callable[[str], dict[str, Any]]:
    """Carga un fixture (copia nueva en cada llamada: los tests pueden mutarla)."""
    return lambda nombre: copy.deepcopy(cargar(nombre))


class FotmobFalso:
    """Transporte httpx que sirve los fixtures como si fuera www.fotmob.com/api.

    * ``ligas[(id, season|None)]`` → payload o código HTTP (int).
    * ``partidos[id]`` → payload o código HTTP. Partidos desconocidos → 404.
    """

    def __init__(self) -> None:
        self.ligas: dict[tuple[str, str | None], Any] = {}
        self.partidos: dict[str, Any] = {}
        self.peticiones: list[httpx.Request] = []

    def con_laliga(self) -> FotmobFalso:
        self.ligas[("87", None)] = cargar("fotmob_league_87.json")
        self.ligas[("87", "2026/2027")] = cargar("fotmob_league_87.json")
        for mid in ("4800001", "4800002", "4800003", "4800005"):
            self.partidos[mid] = cargar(f"fotmob_match_{mid}.json")
        return self

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.peticiones.append(request)
        ruta = request.url.path
        q = request.url.params
        if ruta.endswith("/leagues"):
            valor = self.ligas.get((q.get("id"), q.get("season")), 404)
        elif ruta.endswith("/matchDetails"):
            valor = self.partidos.get(q.get("matchId"), 404)
        else:
            valor = 404
        if isinstance(valor, int):
            return httpx.Response(valor, json={"error": valor})
        return httpx.Response(200, json=valor)

    def proveedor(self) -> FotmobProvider:
        cfg = ConfigHttp(intervalo_minimo=0.0, reintentos=1, backoff_base=0.0, backoff_max=0.0)
        return FotmobProvider(cfg, "https://www.fotmob.com/api", transport=httpx.MockTransport(self))


@pytest.fixture
def fotmob_falso() -> FotmobFalso:
    return FotmobFalso().con_laliga()


@pytest.fixture(autouse=True)
def _restaurar_logging():
    """``cli.main`` reconfigura el logger raíz con el stderr capturado por pytest; se
    restaura para que tests posteriores no escriban en un stream ya cerrado."""
    import logging

    raiz = logging.getLogger()
    handlers, nivel = raiz.handlers[:], raiz.level
    yield
    raiz.handlers[:] = handlers
    raiz.setLevel(nivel)
