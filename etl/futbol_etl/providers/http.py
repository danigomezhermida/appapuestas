"""Cliente HTTP *educado* y reutilizable por cualquier proveedor.

* User-Agent configurable y cabeceras extra opcionales (p. ej. ``FOTMOB_EXTRA_HEADERS``).
* Límite de frecuencia: espera mínima entre peticiones (por defecto ≥ 1 s).
* Reintentos con *backoff* exponencial ante 429/5xx y errores de red, respetando
  ``Retry-After``.
* Caché opcional en disco (JSON) para desarrollo: evita repetir peticiones.

No implementa ningún mecanismo para eludir protecciones anti-bot ni firmas de
peticiones: si la fuente las exige, la solución correcta es un feed con licencia.
"""

from __future__ import annotations

import hashlib
import json
import random
import time
from collections.abc import Callable, Mapping
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

import httpx

from futbol_etl.config import ConfigHttp
from futbol_etl.logs import get_logger
from futbol_etl.providers.base import ErrorProveedor, NoEncontrado, Prohibido

log = get_logger(__name__)

ESTADOS_REINTENTABLES = frozenset({408, 425, 429, 500, 502, 503, 504})


class ClienteHttp:
    def __init__(
        self,
        config: ConfigHttp,
        *,
        transport: httpx.BaseTransport | None = None,
        dormir: Callable[[float], None] = time.sleep,
        reloj: Callable[[], float] = time.monotonic,
    ):
        self.config = config
        self._dormir = dormir
        self._reloj = reloj
        self._ultima: float | None = None
        cabeceras = {
            "User-Agent": config.user_agent,
            "Accept": "application/json",
            "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        }
        cabeceras.update(config.cabeceras_extra)
        self._cliente = httpx.Client(
            headers=cabeceras,
            timeout=config.timeout,
            follow_redirects=True,
            transport=transport,
        )
        self.peticiones = 0  # peticiones reales enviadas (sin contar caché)

    # ------------------------------------------------------------------ caché
    def _ruta_cache(self, url: str, params: Mapping[str, Any] | None) -> Path | None:
        if not self.config.cache_dir:
            return None
        clave = url + "?" + "&".join(f"{k}={params[k]}" for k in sorted(params or {}))
        h = hashlib.sha1(clave.encode("utf-8")).hexdigest()[:20]
        return Path(self.config.cache_dir) / f"{h}.json"

    def _leer_cache(self, ruta: Path | None) -> Any | None:
        if ruta is None or not ruta.exists():
            return None
        if self.config.cache_ttl > 0 and time.time() - ruta.stat().st_mtime > self.config.cache_ttl:
            return None
        try:
            return json.loads(ruta.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None

    def _escribir_cache(self, ruta: Path | None, datos: Any) -> None:
        if ruta is None:
            return
        ruta.parent.mkdir(parents=True, exist_ok=True)
        tmp = ruta.with_suffix(".tmp")
        tmp.write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
        tmp.replace(ruta)

    # ---------------------------------------------------------- ritmo/espera
    def _respetar_intervalo(self) -> None:
        if self._ultima is not None:
            espera = self.config.intervalo_minimo - (self._reloj() - self._ultima)
            if espera > 0:
                self._dormir(espera)
        self._ultima = self._reloj()

    def _espera_reintento(self, intento: int, respuesta: httpx.Response | None) -> float:
        if respuesta is not None:
            ra = respuesta.headers.get("Retry-After")
            if ra:
                try:
                    return min(self.config.backoff_max, max(0.0, float(ra)))
                except ValueError:
                    try:
                        dt = parsedate_to_datetime(ra)
                        return min(self.config.backoff_max, max(0.0, dt.timestamp() - time.time()))
                    except (TypeError, ValueError):
                        pass
        base = self.config.backoff_base * (2**intento)
        return min(self.config.backoff_max, base + random.uniform(0, self.config.backoff_base / 2))

    # ------------------------------------------------------------- petición
    def _pedir(
        self, url: str, params: Mapping[str, Any] | None, cabeceras: Mapping[str, str] | None = None
    ) -> httpx.Response:
        """GET con límite de frecuencia y reintentos. Devuelve sólo respuestas 2xx."""
        ultimo_error: str = ""
        for intento in range(self.config.reintentos + 1):
            self._respetar_intervalo()
            respuesta: httpx.Response | None = None
            try:
                self.peticiones += 1
                respuesta = self._cliente.get(url, params=params, headers=cabeceras)
            except httpx.TransportError as e:
                ultimo_error = f"{type(e).__name__}: {e}"
            else:
                if respuesta.status_code == 404:
                    raise NoEncontrado(f"404 en {respuesta.request.url}")
                if respuesta.status_code in (401, 403):
                    raise Prohibido(f"HTTP {respuesta.status_code} en {respuesta.request.url}")
                if respuesta.status_code in ESTADOS_REINTENTABLES:
                    ultimo_error = f"HTTP {respuesta.status_code}"
                elif respuesta.is_error:
                    raise ErrorProveedor(
                        f"HTTP {respuesta.status_code} en {respuesta.request.url} (no reintentable)"
                    )
                else:
                    return respuesta
            if intento < self.config.reintentos:
                espera = self._espera_reintento(intento, respuesta)
                log.warning(
                    "http_reintento", url=url, intento=intento + 1, error=ultimo_error, espera_s=espera
                )
                self._dormir(espera)
        raise ErrorProveedor(f"{url}: agotados {self.config.reintentos} reintentos ({ultimo_error})")

    def get_json(self, url: str, params: Mapping[str, Any] | None = None) -> Any:
        ruta = self._ruta_cache(url, params)
        cacheado = self._leer_cache(ruta)
        if cacheado is not None:
            log.debug("http_cache", url=url, params=dict(params or {}))
            return cacheado
        respuesta = self._pedir(url, params)
        try:
            datos = respuesta.json()
        except ValueError as e:
            raise ErrorProveedor(f"respuesta no JSON de {respuesta.request.url}") from e
        self._escribir_cache(ruta, datos)
        return datos

    def get_texto(self, url: str, params: Mapping[str, Any] | None = None) -> str:
        """GET de una página (HTML). Misma cortesía (ritmo, reintentos) y caché que ``get_json``."""
        ruta = self._ruta_cache("texto:" + url, params)
        cacheado = self._leer_cache(ruta)
        if isinstance(cacheado, dict) and isinstance(cacheado.get("texto"), str):
            return cacheado["texto"]
        respuesta = self._pedir(url, params, {"Accept": "text/html,application/xhtml+xml"})
        self._escribir_cache(ruta, {"texto": respuesta.text})
        return respuesta.text

    def cerrar(self) -> None:
        self._cliente.close()
