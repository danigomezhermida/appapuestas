from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta, timezone

import pytest

from futbol_etl import mercados
from futbol_etl.config import ARCHIVO_SEED, Config, ErrorConfiguracion
from futbol_etl.ligas import LIGAS_POR_DEFECTO
from futbol_etl.utils import (
    a_entero,
    a_numero,
    es_temporada_valida,
    normalizar_temporada,
    parsear_fecha_utc,
    slugify,
    temporada_a_larga,
    temporada_por_fecha,
)


@pytest.mark.parametrize(
    ("entrada", "esperado"),
    [
        ("2026/2027", "2026-27"),
        ("2025/2026", "2025-26"),
        ("2026-2027", "2026-27"),
        ("2026-27", "2026-27"),
        (" 1999/2000 ", "1999-00"),
        ("1999-00", "1999-00"),
    ],
)
def test_normalizar_temporada(entrada, esperado):
    assert normalizar_temporada(entrada) == esperado
    assert es_temporada_valida(normalizar_temporada(entrada))


@pytest.mark.parametrize("malo", ["2026", "2026/2028", "abc", "", "26/27"])
def test_normalizar_temporada_rechaza(malo):
    with pytest.raises(ValueError):
        normalizar_temporada(malo)


def test_temporada_a_larga():
    assert temporada_a_larga("2025-26") == "2025/2026"
    assert temporada_a_larga("1999-00") == "1999/2000"


def test_temporada_por_fecha_regla_contracts():
    assert temporada_por_fecha(datetime(2026, 7, 1, tzinfo=UTC)) == "2026-27"
    assert temporada_por_fecha(datetime(2026, 6, 30, tzinfo=UTC)) == "2025-26"
    assert temporada_por_fecha(datetime(2027, 1, 15, tzinfo=UTC)) == "2026-27"


@pytest.mark.parametrize(
    ("instante", "esperado"),
    [
        # 30/06 22:30 UTC = 01/07 00:30 en Madrid (CEST): ya es la temporada nueva, como en la web
        (datetime(2027, 6, 30, 22, 30, tzinfo=UTC), "2027-28"),
        (datetime(2027, 6, 30, 21, 59, tzinfo=UTC), "2026-27"),  # 23:59 en Madrid
        (datetime(2027, 6, 30, 22, 0, tzinfo=UTC), "2027-28"),  # 00:00 en Madrid
        (datetime(2027, 6, 30, 22, 30), "2027-28"),  # sin zona = UTC
        # con otra zona horaria se convierte igualmente al calendario de Madrid
        (datetime(2027, 6, 30, 19, 0, tzinfo=timezone(timedelta(hours=-4))), "2027-28"),
        (datetime(2026, 12, 31, 23, 30, tzinfo=UTC), "2026-27"),  # 01/01/2027 en Madrid
    ],
)
def test_temporada_por_fecha_usa_calendario_de_madrid(instante, esperado):
    """Mismo reloj que web/src/lib/temporada.ts (temporadaPorFecha → fechaMadrid)."""
    assert temporada_por_fecha(instante) == esperado


@pytest.mark.parametrize(
    ("nombre", "slug"),
    [
        ("José María Sánchez Martínez", "jose-maria-sanchez-martinez"),
        ("Jesús Gil Manzano", "jesus-gil-manzano"),
        ("Felix Zwayer", "felix-zwayer"),
        ("Daniel Siebert ", "daniel-siebert"),
        ("Tobias Stieler-Müller", "tobias-stieler-muller"),
        ("Ørjan Håland", "orjan-haland"),
        ("Szymon Marciniak (POL)", "szymon-marciniak-pol"),
        ("François Letexier", "francois-letexier"),
        ("Deniz Aytekin ß", "deniz-aytekin-ss"),
    ],
)
def test_slugify(nombre, slug):
    assert slugify(nombre) == slug


@pytest.mark.parametrize(
    ("valor", "esperado"),
    [(14, 14.0), ("2.42", 2.42), ("61%", 61.0), ("450 (88%)", 450.0), ("1,5", 1.5), (None, None), ("-", None),
     ({"value": 3}, 3.0), (True, None), (float("nan"), None)],
)  # fmt: skip
def test_a_numero(valor, esperado):
    assert a_numero(valor) == esperado


def test_a_entero_redondea():
    assert a_entero("2.6") == 3
    assert a_entero(None) is None


def test_parsear_fecha_utc():
    f = parsear_fecha_utc("2026-12-13T20:00:00.000Z")
    assert f == datetime(2026, 12, 13, 20, tzinfo=UTC)
    assert parsear_fecha_utc(1_797_192_000_000) == datetime.fromtimestamp(1_797_192_000, tz=UTC)
    assert parsear_fecha_utc("no es fecha") is None
    assert parsear_fecha_utc("2026-12-13T20:00:00").tzinfo is not None


def test_ligas_por_defecto_coinciden_con_seed():
    texto = ARCHIVO_SEED.read_text(encoding="utf-8")
    filas = re.findall(r"\('([a-z0-9-]+)',\s*'([^']+)',.*?'(fotmob:\d+)'", texto)
    assert len(filas) == 7
    seed = {slug: (nombre, fid) for slug, nombre, fid in filas}
    assert {lg.slug: (lg.nombre, lg.fuente_id) for lg in LIGAS_POR_DEFECTO} == seed


def test_config_desde_entorno(monkeypatch):
    monkeypatch.setenv("FOTMOB_EXTRA_HEADERS", '{"X-Prueba": "1"}')
    monkeypatch.setenv("FOTMOB_MIN_INTERVAL", "0.2")  # se fuerza el mínimo de cortesía (1 s)
    monkeypatch.setenv("FOTMOB_USER_AGENT", "mi-agente/1.0")
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    c = Config.desde_entorno()
    assert c.http.cabeceras_extra == {"X-Prueba": "1"}
    assert c.http.intervalo_minimo == 1.0
    assert c.http.user_agent == "mi-agente/1.0"
    with pytest.raises(ErrorConfiguracion, match="Session pooler"):
        c.exigir_db()


def test_config_respaldo_html(monkeypatch):
    for v in ("FOTMOB_RESPALDO_HTML", "FOTMOB_WEB_URL"):
        monkeypatch.delenv(v, raising=False)
    c = Config.desde_entorno()
    assert c.fotmob_respaldo_html is True and c.fotmob_web_url is None
    monkeypatch.setenv("FOTMOB_RESPALDO_HTML", "0")
    monkeypatch.setenv("FOTMOB_WEB_URL", "https://espejo.example")
    c = Config.desde_entorno()
    assert c.fotmob_respaldo_html is False and c.fotmob_web_url == "https://espejo.example"


@pytest.mark.parametrize("malo", ["no-json", "[1, 2]"])
def test_config_cabeceras_invalidas(monkeypatch, malo):
    monkeypatch.setenv("FOTMOB_EXTRA_HEADERS", malo)
    with pytest.raises(ErrorConfiguracion):
        Config.desde_entorno()


# --------------------------------------------------------------- mercados
def test_claves_mercado_contracts():
    assert set(mercados.MERCADOS_JUGADOR) == {
        "remates", "remates_puerta", "faltas_cometidas", "faltas_recibidas", "entradas",
        "tarjetas", "goles", "asistencias", "goles_asistencias",
    }  # fmt: skip
    assert set(mercados.MERCADOS_EQUIPO) == set(mercados.CONCEDIDO_EQUIPO)
    assert set(mercados.MERCADOS_PARTIDO) == {
        "goles_total", "goles_1p_total", "corners_total", "tarjetas_total", "remates_total", "faltas_total", "btts",
    }  # fmt: skip
    assert set(mercados.FACTOR_RIVAL_JUGADOR) == set(mercados.MERCADOS_JUGADOR)


def test_valores_mercado():
    sj = {"remates": 3, "amarillas": 1, "rojas": None, "goles": 1, "asistencias": None}
    assert mercados.valor_mercado_jugador(sj, "tarjetas") == 1
    assert mercados.valor_mercado_jugador(sj, "goles_asistencias") == 1
    assert mercados.valor_mercado_jugador(sj, "remates") == 3
    assert mercados.valor_mercado_jugador(sj, "entradas") is None
    assert mercados.valor_mercado_jugador(sj, "desconocido") is None
    a = {
        "goles": 2,
        "goles_1p": 1,
        "corners": 7,
        "amarillas": 2,
        "rojas": 0,
        "remates": 15,
        "faltas_cometidas": 12,
    }
    b = {
        "goles": 1,
        "goles_1p": 1,
        "corners": 4,
        "amarillas": 2,
        "rojas": 1,
        "remates": 9,
        "faltas_cometidas": 14,
    }
    assert mercados.valor_mercado_equipo(b, "tarjetas") == 3
    assert mercados.valor_mercado_partido(a, b, "goles_total") == 3
    assert mercados.valor_mercado_partido(a, b, "tarjetas_total") == 5
    assert mercados.valor_mercado_partido(a, b, "btts") == 1
    assert mercados.valor_mercado_partido(a, {**b, "goles": 0}, "btts") == 0


@pytest.mark.parametrize(
    ("valor", "linea", "lado", "esperado"),
    [
        (2, 1.5, "mas", "verde"),
        (1, 1.5, "mas", "rojo"),
        (1, 1.5, "menos", "verde"),
        (2, 1.5, "menos", "rojo"),
        (1, 1.0, "mas", "anulada"),
        (1, 1.0, "menos", "anulada"),
        (None, 0.5, "mas", None),
    ],
)
def test_resultado_linea(valor, linea, lado, esperado):
    assert mercados.resultado_linea(valor, linea, lado) == esperado
