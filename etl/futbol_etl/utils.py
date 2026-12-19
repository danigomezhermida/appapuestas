"""Utilidades neutrales respecto al proveedor (temporadas, slugs, números)."""

from __future__ import annotations

import math
import re
import unicodedata
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

_RE_TEMPORADA = re.compile(r"^(\d{4})-(\d{2})$")
_RE_TEMPORADA_LARGA = re.compile(r"^\s*(\d{4})\s*[/\-]\s*(\d{4}|\d{2})\s*$")
_RE_NUMERO = re.compile(r"-?\d+(?:[.,]\d+)?")

# Calendario de referencia de la regla de temporada por fecha (CONTRACTS §2). El mismo que
# usa la web (web/src/lib/temporada.ts → fechaMadrid), para que ambas capas den la misma
# temporada también en el filo del 30 de junio/1 de julio.
ZONA_CALENDARIO = ZoneInfo("Europe/Madrid")


def normalizar_temporada(valor: str) -> str:
    """Convierte ``'2026/2027'``, ``'2026-2027'`` o ``'2026-27'`` en ``'2026-27'``.

    Lanza ``ValueError`` para formatos no soportados (p. ej. temporadas de año natural
    ``'2026'``, que no existen en las ligas de la app).
    """
    if valor is None:
        raise ValueError("temporada vacía")
    m = _RE_TEMPORADA_LARGA.match(str(valor))
    if not m:
        raise ValueError(f"formato de temporada no soportado: {valor!r}")
    inicio = int(m.group(1))
    fin_txt = m.group(2)
    fin = int(fin_txt) if len(fin_txt) == 4 else (inicio // 100) * 100 + int(fin_txt)
    if len(fin_txt) == 2 and fin < inicio:  # 1999-00
        fin += 100
    if fin != inicio + 1:
        raise ValueError(f"temporada incoherente: {valor!r}")
    return f"{inicio}-{fin % 100:02d}"


def temporada_a_larga(temporada: str) -> str:
    """``'2025-26'`` -> ``'2025/2026'`` (formato de FotMob y otras fuentes)."""
    t = normalizar_temporada(temporada)
    inicio = int(t[:4])
    return f"{inicio}/{inicio + 1}"


def es_temporada_valida(temporada: str) -> bool:
    return bool(_RE_TEMPORADA.match(temporada or ""))


def temporada_por_fecha(fecha: datetime | None = None) -> str:
    """Regla de docs/CONTRACTS.md §2: mes ≥ 7 → ``Y-(Y+1)``; si no ``(Y-1)-Y``.

    El año y el mes son los de la fecha CIVIL en Europe/Madrid (como la web). Un
    ``datetime`` sin zona horaria se interpreta como UTC.
    """
    fecha = fecha or datetime.now(UTC)
    if fecha.tzinfo is None:
        fecha = fecha.replace(tzinfo=UTC)
    civil = fecha.astimezone(ZONA_CALENDARIO)
    inicio = civil.year if civil.month >= 7 else civil.year - 1
    return f"{inicio}-{(inicio + 1) % 100:02d}"


def slugify(texto: str) -> str:
    """Minúsculas, sin acentos, palabras separadas por guiones."""
    if not texto:
        return ""
    texto = texto.replace("ß", "ss").replace("ø", "o").replace("Ø", "o").replace("æ", "ae")
    texto = texto.replace("ł", "l").replace("Ł", "l").replace("đ", "d").replace("ı", "i")
    nfkd = unicodedata.normalize("NFKD", texto)
    ascii_txt = "".join(c for c in nfkd if not unicodedata.combining(c))
    ascii_txt = ascii_txt.encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "-", ascii_txt).strip("-")


def a_numero(valor) -> float | None:
    """Extrae un número de valores heterogéneos: ``14``, ``'2.42'``, ``'61%'``, ``'450 (88%)'``.

    Devuelve ``None`` si no hay número reconocible.
    """
    if valor is None or isinstance(valor, bool):
        return None
    if isinstance(valor, int | float):
        return None if (isinstance(valor, float) and math.isnan(valor)) else float(valor)
    if isinstance(valor, dict):
        for k in ("value", "stat", "val"):
            if k in valor:
                return a_numero(valor[k])
        return None
    m = _RE_NUMERO.search(str(valor))
    if not m:
        return None
    return float(m.group(0).replace(",", "."))


def a_entero(valor) -> int | None:
    n = a_numero(valor)
    return None if n is None else round(n)


def parsear_fecha_utc(valor) -> datetime | None:
    """ISO-8601 (``2026-12-13T20:00:00.000Z``) o epoch (s/ms) → datetime con tz UTC."""
    if valor is None or valor == "":
        return None
    if isinstance(valor, datetime):
        return valor if valor.tzinfo else valor.replace(tzinfo=UTC)
    if isinstance(valor, int | float):
        ts = float(valor)
        if ts > 1e11:  # milisegundos
            ts /= 1000.0
        return datetime.fromtimestamp(ts, tz=UTC)
    txt = str(valor).strip()
    if txt.endswith("Z"):
        txt = txt[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(txt)
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)
