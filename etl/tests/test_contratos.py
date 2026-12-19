"""Contratos compartidos SQL ⇄ Python ⇄ TypeScript (docs/CONTRACTS.md §4–§5).

Sin BD: la réplica Python del resolver frente al golden ``docs/contratos/resolver_casos.json``
y las claves de mercado de ``futbol_etl.mercados`` frente a ``web/src/lib/mercados.ts`` y a
las migraciones SQL. El mismo golden se ejecuta contra PostgreSQL en
``test_integracion_db.py::test_resolver_golden_compartido``.
"""

from __future__ import annotations

import pytest
from contratos import (
    ARCHIVO_MERCADOS_TS,
    cargar_casos,
    claves_sql,
    claves_ts,
    etiquetas_case,
    resolver_python,
)

from futbol_etl import mercados


@pytest.fixture(scope="module")
def casos():
    return cargar_casos()


def test_golden_bien_formado(casos):
    ids = [c["id"] for c in casos["casos"]]
    assert len(ids) == len(set(ids))
    partidos = {p["id"] for p in casos["partidos"]}
    jugadores = {j["id"] for j in casos["jugadores"]}
    for c in casos["casos"]:
        assert c["partido_id"] in partidos, c["id"]
        assert c["lado"] in ("mas", "menos"), c["id"]
        assert c["esperado"]["estado"] in ("pendiente", "verde", "rojo", "anulada"), c["id"]
        if c["tipo_objetivo"] == "jugador":
            assert c["jugador_id"] in jugadores, c["id"]
        if c["tipo_objetivo"] == "equipo":
            assert c["equipo_id"] in casos["equipos"], c["id"]
    # cada mercado de partido aparece al menos una vez en el golden
    usados = {c["mercado"] for c in casos["casos"] if c["tipo_objetivo"] == "partido"}
    assert set(mercados.MERCADOS_PARTIDO) <= usados
    # y el caso que motivó el golden: BTTS con goles NULL queda pendiente
    btts_null = [c for c in casos["casos"] if c["mercado"] == "btts" and c["partido_id"] == 4]
    assert btts_null and all(c["esperado"]["estado"] == "pendiente" for c in btts_null)


def test_replica_python_coincide_con_golden(casos):
    res = resolver_python(casos)
    for c in casos["casos"]:
        esperado = (c["esperado"]["estado"], c["esperado"]["valor_real"])
        assert res[c["id"]] == esperado, (c["id"], c["nota"], res[c["id"]])


@pytest.mark.parametrize(
    ("local", "visitante", "esperado"),
    [
        ({"goles": None}, {"goles": 1}, None),
        ({"goles": 1}, {"goles": None}, None),
        ({"goles": 0}, {"goles": 0}, 0.0),
        ({"goles": 2}, {"goles": 1}, 1.0),
    ],
)
def test_btts_null(local, visitante, esperado):
    assert mercados.valor_mercado_partido(local, visitante, "btts") == esperado


def test_claves_python_coinciden_con_sql():
    sql = claves_sql()
    assert sql["MERCADOS_JUGADOR"] == list(mercados.MERCADOS_JUGADOR)
    assert sql["MERCADOS_EQUIPO"] == list(mercados.MERCADOS_EQUIPO)
    assert sql["MERCADOS_PARTIDO"] == list(mercados.MERCADOS_PARTIDO)


def test_claves_python_coinciden_con_ts():
    if not ARCHIVO_MERCADOS_TS.exists():
        pytest.skip("web/ no está en este checkout")
    ts = claves_ts()
    assert ts["MERCADOS_JUGADOR"] == list(mercados.MERCADOS_JUGADOR)
    assert ts["MERCADOS_EQUIPO"] == list(mercados.MERCADOS_EQUIPO)
    assert ts["MERCADOS_PARTIDO"] == list(mercados.MERCADOS_PARTIDO)
    assert ts["CONCESION_EQUIPO"] == mercados.CONCEDIDO_EQUIPO
    assert ts["CONCESION_JUGADOR"] == mercados.FACTOR_RIVAL_JUGADOR


def test_extractor_de_claves_detecta_divergencias():
    """El extractor no es trivialmente vacío: una clave renombrada en TS/SQL se nota."""
    ts = claves_ts(
        'export const MERCADOS_JUGADOR = ["remates", "tiros"] as const;\n'
        'export const MERCADOS_EQUIPO = ["goles"] as const;\n'
        'export const MERCADOS_PARTIDO = ["btts"] as const;\n'
        'export const CONCESION_EQUIPO: Record<A, B> = {\n  goles: "goles_encajados",\n};\n'
        'export const CONCESION_JUGADOR: Record<A, B> = {\n  remates: "remates_concedidos",\n};\n'
    )
    assert ts["MERCADOS_JUGADOR"] == ["remates", "tiros"]
    assert ts["CONCESION_EQUIPO"] == {"goles": "goles_encajados"}
    cuerpo = (
        "v := case r.mercado\n  when 'goles_total' then a.goles + b.goles\n"
        "  when 'btts' then case when a.goles is null then null\n"
        "                      when a.goles > 0 then 1 else 0 end\n  else null end;"
    )
    assert etiquetas_case(cuerpo, "r.mercado") == ["goles_total", "btts"]
