"""Configuración por variables de entorno (ver etl/README.md)."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path


def _raiz_repo() -> Path:
    """Raíz del repositorio (donde está ``supabase/``).

    ``ETL_REPO_ROOT`` si existe; si no, el árbol de fuentes (instalación editable) o el
    primer directorio con ``supabase/migrations`` subiendo desde el directorio actual
    (instalación normal con ``pip install ./etl``).
    """
    if os.environ.get("ETL_REPO_ROOT"):
        return Path(os.environ["ETL_REPO_ROOT"]).resolve()
    fuente = Path(__file__).resolve().parents[2]
    if (fuente / "supabase" / "migrations").is_dir():
        return fuente
    for d in (Path.cwd(), *Path.cwd().parents):
        if (d / "supabase" / "migrations").is_dir():
            return d
    return fuente


RAIZ_REPO = _raiz_repo()
DIR_MIGRACIONES = RAIZ_REPO / "supabase" / "migrations"
ARCHIVO_SEED = RAIZ_REPO / "supabase" / "seed.sql"

USER_AGENT_POR_DEFECTO = "futbol-valor-etl/0.1 (+uso personal; contacto en el repositorio)"


class ErrorConfiguracion(RuntimeError):
    pass


def _float(nombre: str, defecto: float) -> float:
    valor = os.environ.get(nombre)
    if valor in (None, ""):
        return defecto
    try:
        return float(valor)
    except ValueError as e:
        raise ErrorConfiguracion(f"{nombre} debe ser numérico, recibido {valor!r}") from e


def _int(nombre: str, defecto: int) -> int:
    return int(_float(nombre, defecto))


def _bool(nombre: str, defecto: bool) -> bool:
    valor = (os.environ.get(nombre) or "").strip().lower()
    if not valor:
        return defecto
    return valor not in ("0", "false", "no", "off")


def _cabeceras_extra(valor: str | None) -> dict[str, str]:
    if not valor:
        return {}
    try:
        datos = json.loads(valor)
    except json.JSONDecodeError as e:
        raise ErrorConfiguracion("FOTMOB_EXTRA_HEADERS debe ser un objeto JSON") from e
    if not isinstance(datos, dict):
        raise ErrorConfiguracion("FOTMOB_EXTRA_HEADERS debe ser un objeto JSON {cabecera: valor}")
    return {str(k): str(v) for k, v in datos.items()}


@dataclass
class ConfigHttp:
    user_agent: str = USER_AGENT_POR_DEFECTO
    timeout: float = 20.0
    intervalo_minimo: float = 1.5  # segundos entre peticiones (≥ 1 s por cortesía)
    reintentos: int = 4
    backoff_base: float = 2.0
    backoff_max: float = 60.0
    cache_dir: Path | None = None
    cache_ttl: float = 0.0  # 0 = sin caducidad
    cabeceras_extra: dict[str, str] = field(default_factory=dict)


@dataclass
class Config:
    db_url: str | None
    proveedor: str
    http: ConfigHttp
    fotmob_base_url: str
    fotmob_web_url: str | None = None  # None = base_url sin "/api"
    fotmob_respaldo_html: bool = True
    dias_proximos: int = 5
    dias_reintento: int = 14
    minutos_onces: int = 60

    @classmethod
    def desde_entorno(cls) -> Config:
        cache = os.environ.get("FOTMOB_CACHE_DIR")
        http = ConfigHttp(
            user_agent=os.environ.get("FOTMOB_USER_AGENT") or USER_AGENT_POR_DEFECTO,
            timeout=_float("FOTMOB_TIMEOUT", 20.0),
            intervalo_minimo=max(1.0, _float("FOTMOB_MIN_INTERVAL", 1.5)),
            reintentos=_int("FOTMOB_MAX_RETRIES", 4),
            backoff_base=_float("FOTMOB_BACKOFF_BASE", 2.0),
            cache_dir=Path(cache) if cache else None,
            cache_ttl=_float("FOTMOB_CACHE_TTL", 0.0),
            cabeceras_extra=_cabeceras_extra(os.environ.get("FOTMOB_EXTRA_HEADERS")),
        )
        return cls(
            db_url=os.environ.get("SUPABASE_DB_URL") or None,
            proveedor=(os.environ.get("ETL_PROVIDER") or "fotmob").lower(),
            http=http,
            fotmob_base_url=os.environ.get("FOTMOB_BASE_URL") or "https://www.fotmob.com/api",
            fotmob_web_url=os.environ.get("FOTMOB_WEB_URL") or None,
            fotmob_respaldo_html=_bool("FOTMOB_RESPALDO_HTML", True),
            dias_proximos=_int("ETL_DIAS_PROXIMOS", 5),
            dias_reintento=_int("ETL_DIAS_REINTENTO", 14),
            minutos_onces=_int("ETL_MINUTOS_ONCES", 60),
        )

    def exigir_db(self) -> str:
        if not self.db_url:
            raise ErrorConfiguracion(
                "Falta SUPABASE_DB_URL (cadena de conexión PostgreSQL; en GitHub Actions usa la URL "
                "del *Session pooler* de Supabase, el host directo sólo tiene IPv6). "
                "Usa --dry-run para probar sin base de datos."
            )
        return self.db_url
