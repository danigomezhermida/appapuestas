"""Utilidades de los tests de contrato SQL ⇄ Python ⇄ TypeScript (docs/CONTRACTS.md §4–§5).

* ``cargar_casos()`` lee el golden compartido ``docs/contratos/resolver_casos.json``, que
  recorren el resolver SQL (test de integración), la réplica Python (``resolver_python``)
  y ``resolverLineasLocales()`` de la web.
* ``claves_ts()`` / ``claves_sql()`` extraen las claves de mercado de
  ``web/src/lib/mercados.ts`` y de la última definición de cada función SQL en
  ``supabase/migrations`` para compararlas con ``futbol_etl.mercados``.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from futbol_etl import mercados
from futbol_etl.config import DIR_MIGRACIONES, RAIZ_REPO

ARCHIVO_CASOS = RAIZ_REPO / "docs" / "contratos" / "resolver_casos.json"
ARCHIVO_MERCADOS_TS = RAIZ_REPO / "web" / "src" / "lib" / "mercados.ts"


def cargar_casos() -> dict[str, Any]:
    return json.loads(ARCHIVO_CASOS.read_text(encoding="utf-8"))


def resolver_python(doc: Mapping[str, Any]) -> dict[str, tuple[str, float | None]]:
    """Réplica Python de ``resolver_lineas_pendientes()`` sobre el golden.

    Devuelve ``{id_caso: (estado, valor_real)}``. Las líneas que el resolver no toca
    (otro modo, ya resueltas, partido sin stats completas o sin dato) conservan su estado
    y ``valor_real`` = ``None``.
    """
    partidos = {p["id"]: p for p in doc["partidos"]}
    sj = {(s["partido_id"], s["jugador_id"]): s for s in doc["statsJugador"]}
    se = {(s["partido_id"], s["equipo_id"]): s for s in doc["statsEquipo"]}
    out: dict[str, tuple[str, float | None]] = {}
    for caso in doc["casos"]:
        intacta = (caso["estado"], None)
        p = partidos.get(caso["partido_id"])
        if caso["estado"] != "pendiente" or caso["modo"] != "partido" or p is None:
            out[caso["id"]] = intacta
            continue
        if not (p["stats_completas"] or p["estado"] == "cancelado"):
            out[caso["id"]] = intacta
            continue
        v: float | None = None
        if p["estado"] == "cancelado":
            out[caso["id"]] = ("anulada", None)
            continue
        if caso["tipo_objetivo"] == "jugador":
            fila = sj.get((p["id"], caso["jugador_id"]))
            if fila is None or not fila.get("minutos"):
                out[caso["id"]] = ("anulada", None)
                continue
            v = mercados.valor_mercado_jugador(fila, caso["mercado"])
        elif caso["tipo_objetivo"] == "equipo":
            fila = se.get((p["id"], caso["equipo_id"]))
            if fila is not None:
                v = mercados.valor_mercado_equipo(fila, caso["mercado"])
        else:
            a, b = se.get((p["id"], p["local_id"])), se.get((p["id"], p["visitante_id"]))
            if a is not None and b is not None:
                v = mercados.valor_mercado_partido(a, b, caso["mercado"])
        estado = mercados.resultado_linea(v, float(caso["linea"]), caso["lado"])
        out[caso["id"]] = intacta if estado is None else (estado, v)
    return out


# ---------------------------------------------------------------------------------
# Claves de mercado en TS y SQL
# ---------------------------------------------------------------------------------
def claves_ts(texto: str | None = None) -> dict[str, list[str] | dict[str, str]]:
    """Arrays ``MERCADOS_*`` y mapas ``CONCESION_*`` de ``web/src/lib/mercados.ts``."""
    texto = ARCHIVO_MERCADOS_TS.read_text(encoding="utf-8") if texto is None else texto
    out: dict[str, list[str] | dict[str, str]] = {}
    for nombre in ("MERCADOS_JUGADOR", "MERCADOS_EQUIPO", "MERCADOS_PARTIDO"):
        m = re.search(rf"export const {nombre}\s*=\s*\[(.*?)\]\s*as const", texto, re.S)
        assert m, f"{nombre} no encontrado en mercados.ts"
        out[nombre] = re.findall(r'"([a-z0-9_]+)"', m.group(1))
    for nombre in ("CONCESION_EQUIPO", "CONCESION_JUGADOR"):
        m = re.search(rf"export const {nombre}\s*:[^=]*=\s*\{{(.*?)\}};", texto, re.S)
        assert m, f"{nombre} no encontrado en mercados.ts"
        out[nombre] = dict(re.findall(r'([a-z0-9_]+)\s*:\s*"([a-z0-9_]+)"', m.group(1)))
    return out


def definicion_sql(funcion: str, directorio: Path = DIR_MIGRACIONES) -> str:
    """Cuerpo de la ÚLTIMA definición de ``funcion`` en las migraciones (orden de aplicación)."""
    ultima = None
    for archivo in sorted(directorio.glob("[0-9][0-9][0-9][0-9]_*.sql")):
        texto = archivo.read_text(encoding="utf-8")
        # Cuerpo entre `as $$` y el primer `$$;` que lo cierra.
        for m in re.finditer(rf"create or replace function {funcion}\(.*?\$\$;", texto, re.S | re.I):
            ultima = m.group(0)
    assert ultima, f"{funcion} no está definida en {directorio}"
    return ultima


def etiquetas_case(cuerpo: str, selector: str = "mercado") -> list[str]:
    """Etiquetas ``when '<clave>'`` del ``case <selector>`` (ignora los case anidados)."""
    m = re.search(rf"case\s+{re.escape(selector)}\b(.*?)\belse null end", cuerpo, re.S | re.I)
    assert m, f"no hay 'case {selector}' en la definición"
    return re.findall(r"when\s+'([a-z0-9_]+)'", m.group(1))


def claves_sql(cuerpos: Mapping[str, str] | None = None) -> dict[str, list[str]]:
    """Claves de los CASE de ``valor_mercado_jugador``/``_equipo`` y del bloque 'partido'
    de ``resolver_lineas_pendientes``. ``cuerpos`` permite pasar definiciones leídas de una
    BD (``pg_get_functiondef``) en lugar de los ficheros de migración."""

    def cuerpo(f: str) -> str:
        return cuerpos[f] if cuerpos is not None else definicion_sql(f)

    return {
        "MERCADOS_JUGADOR": etiquetas_case(cuerpo("valor_mercado_jugador")),
        "MERCADOS_EQUIPO": etiquetas_case(cuerpo("valor_mercado_equipo")),
        "MERCADOS_PARTIDO": etiquetas_case(cuerpo("resolver_lineas_pendientes"), "r.mercado"),
    }
