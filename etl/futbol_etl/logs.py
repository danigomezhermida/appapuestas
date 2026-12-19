"""Logging estructurado (JSON por línea en CI; texto legible en local).

Uso::

    log = get_logger(__name__)
    log.info("partido_cargado", partido="fotmob:4506263", jugadores=28)
"""

from __future__ import annotations

import json
import logging
import os
import sys
from datetime import UTC, datetime
from typing import Any

_CAMPOS_ESTANDAR = set(logging.LogRecord("", 0, "", 0, "", (), None).__dict__) | {"message", "asctime"}


class FormateadorJSON(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        datos: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, tz=UTC).isoformat(timespec="milliseconds"),
            "nivel": record.levelname.lower(),
            "logger": record.name,
            "evento": record.getMessage(),
        }
        for k, v in record.__dict__.items():
            if k not in _CAMPOS_ESTANDAR and not k.startswith("_"):
                datos[k] = v
        if record.exc_info:
            datos["excepcion"] = self.formatException(record.exc_info)
        return json.dumps(datos, ensure_ascii=False, default=str)


class FormateadorTexto(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        base = (
            f"{datetime.fromtimestamp(record.created, tz=UTC):%H:%M:%S} "
            f"{record.levelname:<7} {record.name}: {record.getMessage()}"
        )
        extras = {
            k: v for k, v in record.__dict__.items() if k not in _CAMPOS_ESTANDAR and not k.startswith("_")
        }
        if extras:
            base += " " + " ".join(f"{k}={v}" for k, v in extras.items())
        if record.exc_info:
            base += "\n" + self.formatException(record.exc_info)
        return base


class LoggerEstructurado:
    """Envoltorio fino: los kwargs se convierten en campos del registro."""

    def __init__(self, logger: logging.Logger):
        self._logger = logger

    def _log(self, nivel: int, evento: str, exc_info: bool = False, **campos: Any) -> None:
        if self._logger.isEnabledFor(nivel):
            # Evita colisiones con atributos reservados de LogRecord.
            extra = {(f"{k}_" if k in _CAMPOS_ESTANDAR else k): v for k, v in campos.items()}
            self._logger.log(nivel, evento, extra=extra, exc_info=exc_info, stacklevel=3)

    def debug(self, evento: str, **campos: Any) -> None:
        self._log(logging.DEBUG, evento, **campos)

    def info(self, evento: str, **campos: Any) -> None:
        self._log(logging.INFO, evento, **campos)

    def warning(self, evento: str, **campos: Any) -> None:
        self._log(logging.WARNING, evento, **campos)

    def error(self, evento: str, **campos: Any) -> None:
        self._log(logging.ERROR, evento, **campos)

    def exception(self, evento: str, **campos: Any) -> None:
        self._log(logging.ERROR, evento, exc_info=True, **campos)


def get_logger(nombre: str) -> LoggerEstructurado:
    return LoggerEstructurado(logging.getLogger(nombre))


def configurar_logging(nivel: str | None = None, formato: str | None = None) -> None:
    """``ETL_LOG_LEVEL`` (INFO) y ``ETL_LOG_FORMAT`` (``json`` | ``texto``; por defecto json
    si no hay TTY, p. ej. en GitHub Actions)."""
    nivel = (nivel or os.environ.get("ETL_LOG_LEVEL") or "INFO").upper()
    formato = (formato or os.environ.get("ETL_LOG_FORMAT") or "").lower()
    if not formato:
        formato = "texto" if sys.stderr.isatty() else "json"
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(FormateadorJSON() if formato == "json" else FormateadorTexto())
    raiz = logging.getLogger()
    raiz.handlers[:] = [handler]
    raiz.setLevel(nivel)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
