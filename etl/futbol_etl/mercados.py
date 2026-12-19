"""Claves de mercado compartidas (docs/CONTRACTS.md §4–§5).

Deben coincidir literalmente con las funciones SQL (``0004_resolver_lineas.sql``, con el
resolver redefinido en ``0005_btts_null.sql``) y ``web/src/lib/mercados.ts``. Lo comprueban
``tests/test_contratos.py`` (claves en las tres capas + golden compartido
``docs/contratos/resolver_casos.json``) y el test de integración (mismo golden contra
``resolver_lineas_pendientes()`` y ``valor_mercado_*`` sobre filas reales).

Convención de tarjetas: cada tarjeta cuenta 1 (``amarillas + rojas``). Una doble
amarilla suma ``amarillas + 1`` **y** ``rojas + 1`` (docs/FOTMOB_DATOS_REALES.md),
coherente con ``red_cards`` del equipo en FotMob: una primera amarilla + una doble
amarilla = 2 amarillas + 1 roja = 3 tarjetas.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Literal

TipoObjetivo = Literal["jugador", "equipo", "partido"]
Lado = Literal["mas", "menos"]
EstadoLinea = Literal["verde", "rojo", "anulada"]

MERCADOS_JUGADOR: dict[str, str] = {
    "remates": "Remates",
    "remates_puerta": "A puerta",
    "faltas_cometidas": "Faltas",
    "faltas_recibidas": "Faltas recibidas",
    "entradas": "Entradas",
    "tarjetas": "Tarjetas",
    "goles": "Goles",
    "asistencias": "Asistencias",
    "goles_asistencias": "Goles/Asist.",
}

MERCADOS_EQUIPO: dict[str, str] = {
    "goles": "Goles",
    "goles_1p": "Goles 1ª parte",
    "corners": "Córners",
    "tarjetas": "Tarjetas",
    "remates": "Remates",
    "remates_puerta": "A puerta",
    "faltas_cometidas": "Faltas",
}

# Contraparte "concedida" de cada mercado de equipo (factor rival).
CONCEDIDO_EQUIPO: dict[str, str] = {
    "goles": "goles_encajados",
    "goles_1p": "goles_encajados_1p",
    "corners": "corners_concedidos",
    "tarjetas": "tarjetas_rival",
    "remates": "remates_concedidos",
    "remates_puerta": "remates_puerta_concedidos",
    "faltas_cometidas": "faltas_recibidas",
}

MERCADOS_PARTIDO: dict[str, str] = {
    "goles_total": "Goles (total)",
    "goles_1p_total": "Goles 1ª parte (total)",
    "corners_total": "Córners (total)",
    "tarjetas_total": "Tarjetas (total)",
    "remates_total": "Remates (total)",
    "faltas_total": "Faltas (total)",
    "btts": "Ambos marcan",
}

# Factor rival para mercados de jugador: qué columna del rival se mira.
FACTOR_RIVAL_JUGADOR: dict[str, str] = {
    "remates": "remates_concedidos",
    "remates_puerta": "remates_puerta_concedidos",
    "faltas_cometidas": "faltas_recibidas",
    "faltas_recibidas": "faltas_cometidas",
    "entradas": "posesion",
    "tarjetas": "faltas_recibidas",
    "goles": "goles_encajados",
    "asistencias": "goles_encajados",
    "goles_asistencias": "goles_encajados",
}


def _n(v) -> float:
    return 0.0 if v is None else float(v)


def valor_mercado_jugador(stats: Mapping, mercado: str) -> float | None:
    """Réplica de ``valor_mercado_jugador`` (SQL). ``stats`` = fila de stats_jugador_partido."""
    if mercado == "tarjetas":
        return _n(stats.get("amarillas")) + _n(stats.get("rojas"))
    if mercado == "goles_asistencias":
        return _n(stats.get("goles")) + _n(stats.get("asistencias"))
    if mercado in MERCADOS_JUGADOR:
        v = stats.get(mercado)
        return None if v is None else float(v)
    return None


def valor_mercado_equipo(stats: Mapping, mercado: str) -> float | None:
    """Réplica de ``valor_mercado_equipo`` (SQL). ``stats`` = fila de stats_equipo_partido."""
    if mercado == "tarjetas":
        return _n(stats.get("amarillas")) + _n(stats.get("rojas"))
    if mercado in MERCADOS_EQUIPO:
        v = stats.get(mercado)
        return None if v is None else float(v)
    return None


def valor_mercado_partido(local: Mapping, visitante: Mapping, mercado: str) -> float | None:
    """Suma de ambas filas de stats_equipo_partido (réplica del bloque 'partido' del resolver)."""

    def suma(col: str) -> float | None:
        a, b = local.get(col), visitante.get(col)
        return None if a is None or b is None else float(a) + float(b)

    if mercado == "goles_total":
        return suma("goles")
    if mercado == "goles_1p_total":
        return suma("goles_1p")
    if mercado == "corners_total":
        return suma("corners")
    if mercado == "remates_total":
        return suma("remates")
    if mercado == "faltas_total":
        return suma("faltas_cometidas")
    if mercado == "tarjetas_total":
        return sum(_n(x.get(c)) for x in (local, visitante) for c in ("amarillas", "rojas"))
    if mercado == "btts":  # marcador desconocido → None (no 0), como SQL (0005) y TS
        if local.get("goles") is None or visitante.get("goles") is None:
            return None
        return 1.0 if local["goles"] > 0 and visitante["goles"] > 0 else 0.0
    return None


def resultado_linea(valor: float | None, linea: float, lado: Lado = "mas") -> EstadoLinea | None:
    """Regla de docs/CONTRACTS.md §5. ``None`` si falta el dato (se reintenta después)."""
    if valor is None:
        return None
    if valor == linea:
        return "anulada"
    if (lado == "mas" and valor > linea) or (lado == "menos" and valor < linea):
        return "verde"
    return "rojo"
