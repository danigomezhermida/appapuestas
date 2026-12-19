"""Integración contra un PostgreSQL real (ver tests/pg.py).

Prepara un entorno equivalente a Supabase (roles anon/authenticated/service_role,
``auth.users``, ``auth.uid()``, privilegios por defecto), aplica TODAS las migraciones +
seed (dos veces, para comprobar que son re-ejecutables) y ejercita el cargador completo
con el proveedor FotMob servido desde fixtures.
"""

from __future__ import annotations

import copy
import os
import uuid
from datetime import UTC, datetime
from decimal import Decimal

import psycopg
import pytest
from conftest import FotmobFalso, cargar
from contratos import cargar_casos, claves_sql, resolver_python
from pg import base_datos_temporal, preparar_supabase, servidor_postgres
from psycopg.rows import dict_row

from futbol_etl import jobs, mercados
from futbol_etl.config import ARCHIVO_SEED, Config, ConfigHttp
from futbol_etl.db import BaseDatos
from futbol_etl.providers.fotmob import parsear_detalle

pytestmark = pytest.mark.integracion

AHORA = datetime(2026, 12, 19, 5, 30, tzinfo=UTC)
TABLAS = (
    "ligas", "equipos", "jugadores", "arbitros", "partidos", "partido_onces",
    "stats_equipo_partido", "stats_jugador_partido",
)  # fmt: skip
TABLAS_STATS = ("ligas", "equipos", "jugadores", "arbitros", "partidos", "partido_onces",
                "stats_equipo_partido", "stats_jugador_partido")  # fmt: skip


# =============================================================================
# Fixtures
# =============================================================================
@pytest.fixture(scope="session")
def servidor():
    with servidor_postgres() as srv:
        if srv is None:
            if os.environ.get("ETL_TESTS_REQUIRE_DB"):
                pytest.fail("ETL_TESTS_REQUIRE_DB=1 pero no hay PostgreSQL disponible")
            pytest.skip("No hay PostgreSQL disponible (define TEST_DATABASE_URL o instala postgresql)")
        yield srv


def _migrar(url: str) -> None:
    db = BaseDatos.desde_url(url)
    try:
        for m in jobs.migraciones():
            db.aplicar_sql(m)
        db.aplicar_sql(ARCHIVO_SEED)
    finally:
        db.cerrar()


@pytest.fixture(scope="module")
def url_bd(servidor):
    with base_datos_temporal(servidor) as url:
        preparar_supabase(url)
        _migrar(url)
        _migrar(url)  # re-ejecutable
        with psycopg.connect(url, autocommit=True) as c:
            c.execute("update ligas set activa = (slug in ('premier-league', 'laliga'))")
        yield url


@pytest.fixture(scope="module")
def falso() -> FotmobFalso:
    f = FotmobFalso().con_laliga()
    f.ligas[("47", None)] = 503  # la Premier falla siempre
    return f


def _config(url: str) -> Config:
    return Config(
        db_url=url, proveedor="fotmob", http=ConfigHttp(), fotmob_base_url="https://www.fotmob.com/api"
    )


def _ejecutar(url: str, falso: FotmobFalso, tarea, *args, ahora=AHORA, **opc):
    db = BaseDatos.desde_url(url)
    try:
        ctx = jobs.Contexto(_config(url), falso.proveedor(), db, jobs.Opciones(ahora=ahora, **opc))
        return tarea(ctx, *args)
    finally:
        db.cerrar()


def _conteos(c: psycopg.Connection) -> dict[str, int]:
    return {t: c.execute(f"select count(*) from {t}").fetchone()[0] for t in TABLAS}


def _volcado(c: psycopg.Connection) -> dict[str, list]:
    """Contenido de las tablas sin columnas de auditoría (actualizado_en)."""
    out = {}
    for t in TABLAS:
        cols = [
            r[0]
            for r in c.execute(
                "select column_name from information_schema.columns where table_name = %s "
                "and column_name <> 'actualizado_en' order by ordinal_position",
                (t,),
            )
        ]
        lista = ", ".join(cols)
        out[t] = c.execute(f"select {lista} from {t} order by {lista}").fetchall()
    return out


@pytest.fixture(scope="module")
def cargada(url_bd, falso):
    """Ejecuta la diaria DOS veces sobre los mismos fixtures."""
    r1 = _ejecutar(url_bd, falso, jobs.diaria)
    with psycopg.connect(url_bd) as c:
        conteos1, volcado1 = _conteos(c), _volcado(c)
    r2 = _ejecutar(url_bd, falso, jobs.diaria)
    with psycopg.connect(url_bd) as c:
        conteos2, volcado2 = _conteos(c), _volcado(c)
    return {"r1": r1, "r2": r2, "conteos": (conteos1, conteos2), "volcado": (volcado1, volcado2)}


@pytest.fixture
def conn(url_bd):
    with psycopg.connect(url_bd, autocommit=True, row_factory=dict_row) as c:
        yield c


def _id(c, tabla: str, fuente_id: str) -> int:
    return c.execute(f"select id from {tabla} where fuente_id = %s", (fuente_id,)).fetchone()["id"]


# =============================================================================
# Migraciones
# =============================================================================
def test_migraciones_aplicadas_y_reejecutables(url_bd, conn):
    tablas = {
        r["tablename"] for r in conn.execute("select tablename from pg_tables where schemaname = 'public'")
    }
    assert set(TABLAS) | {"sync_log", "seguimiento_lineas", "preferencias_usuario"} <= tablas
    vistas = {
        r["viewname"] for r in conn.execute("select viewname from pg_views where schemaname = 'public'")
    }
    assert {"v_equipo_temporada", "v_liga_medias", "v_arbitro_temporada", "v_estado_sync"} <= vistas
    assert conn.execute("select count(*) as n from ligas").fetchone()["n"] == 7
    _migrar(url_bd)  # una tercera vez, con datos dentro
    assert conn.execute("select count(*) as n from ligas").fetchone()["n"] == 7
    rls = {
        r["relname"]: r["relrowsecurity"]
        for r in conn.execute("select relname, relrowsecurity from pg_class where relname = any(%s)",
                              ([*TABLAS_STATS, "seguimiento_lineas", "sync_log"],))
    }  # fmt: skip
    assert all(rls.values()) and len(rls) == len(TABLAS_STATS) + 2


# =============================================================================
# Carga diaria
# =============================================================================
def test_diaria_resultado_y_sync_log(cargada, conn):
    r1 = {r["liga"]: r for r in cargada["r1"]["ligas"]}
    assert set(r1) == {"premier-league", "laliga"}
    assert r1["premier-league"]["estado"] == "error"  # no detiene a LaLiga
    assert r1["laliga"]["estado"] == "parcial"
    assert r1["laliga"]["nuevos"] == 3 and r1["laliga"]["reintentados"] == 0
    r2 = {r["liga"]: r for r in cargada["r2"]["ligas"]}
    # segunda vez: 4800002 (incompleto, < 14 días) se reintenta; 4800007 (fallido hace
    # 19 días, fuera de la ventana) ya no se pide -> la liga queda 'ok'
    assert r2["laliga"]["estado"] == "ok"
    assert r2["laliga"]["nuevos"] == 0 and r2["laliga"]["reintentados"] == 1
    assert r2["laliga"]["detalle"]["fallidos"] == []
    assert r2["laliga"]["detalle"]["incompletos"] == ["fotmob:4800002"]
    filas = conn.execute(
        "select l.slug, s.tarea, s.estado::text as estado, s.partidos_nuevos, s.partidos_reintentados, s.detalle "
        "from sync_log s join ligas l on l.id = s.liga_id where s.tarea = 'diaria' order by s.id"
    ).fetchall()
    assert [(f["slug"], f["estado"]) for f in filas] == [
        ("premier-league", "error"), ("laliga", "parcial"), ("premier-league", "error"), ("laliga", "ok"),
    ]  # fmt: skip
    laliga1 = filas[1]
    assert (laliga1["partidos_nuevos"], laliga1["partidos_reintentados"]) == (3, 0)
    assert laliga1["detalle"]["temporada"] == "2026-27"
    assert laliga1["detalle"]["incompletos"] == ["fotmob:4800002"]
    assert laliga1["detalle"]["proximos"] == 1
    assert "error" in filas[0]["detalle"]


def test_idempotencia_cero_duplicados(cargada, conn):
    c1, c2 = cargada["conteos"]
    assert c1 == c2
    assert c1 == {
        "ligas": 7, "equipos": 6, "jugadores": 57, "arbitros": 2, "partidos": 7,
        "partido_onces": 106, "stats_equipo_partido": 6, "stats_jugador_partido": 52,
    }  # fmt: skip
    v1, v2 = cargada["volcado"]
    assert v1 == v2
    for t, clave in (("equipos", "fuente_id"), ("jugadores", "fuente_id"), ("partidos", "fuente_id"),
                     ("arbitros", "fuente_id")):  # fmt: skip
        dup = conn.execute(f"select count(*) - count(distinct {clave}) as d from {t}").fetchone()["d"]
        assert dup == 0


def test_partidos_y_desnormalizados(cargada, conn):
    p = conn.execute(
        "select p.*, p.estado::text as est, p.tipo_once::text as tonce, a.nombre as arbitro "
        "from partidos p left join arbitros a on a.id = p.arbitro_id where p.fuente_id = 'fotmob:4800001'"
    ).fetchone()
    laliga = _id(conn, "ligas", "fotmob:87")
    rm, bar = _id(conn, "equipos", "fotmob:8633"), _id(conn, "equipos", "fotmob:8634")
    assert (p["liga_id"], p["temporada"], p["jornada"], p["est"]) == (laliga, "2026-27", 16, "finalizado")
    assert (p["local_id"], p["visitante_id"]) == (rm, bar)
    assert (p["goles_local"], p["goles_visitante"], p["goles_local_1p"], p["goles_visitante_1p"]) == (
        2,
        1,
        1,
        1,
    )
    assert (p["penaltis_local"], p["penaltis_visitante"]) == (0, 1)
    assert p["arbitro"] == "José María Sánchez Martínez"
    assert p["stats_completas"] is True and p["tonce"] == "oficial"
    estados = {
        r["fuente_id"]: (r["estado"], r["stats_completas"], r["tipo_once"])
        for r in conn.execute(
            "select fuente_id, estado::text, stats_completas, tipo_once::text from partidos"
        )
    }
    assert estados["fotmob:4800002"] == ("finalizado", False, "oficial")
    assert estados["fotmob:4800003"] == ("programado", False, "previsto")
    assert estados["fotmob:4800006"][0] == "aplazado"
    assert estados["fotmob:4800007"] == ("finalizado", False, "ninguno")  # sólo calendario
    # columnas desnormalizadas coherentes con partidos
    incoherentes = conn.execute(
        """
        select count(*) as n from stats_equipo_partido s join partidos p on p.id = s.partido_id
        where s.temporada <> p.temporada or s.liga_id <> p.liga_id or s.fecha_utc <> p.fecha_utc
           or s.es_local <> (s.equipo_id = p.local_id)
           or s.rival_id <> case when s.es_local then p.visitante_id else p.local_id end
        """
    ).fetchone()["n"]
    assert incoherentes == 0
    incoherentes = conn.execute(
        """
        select count(*) as n from stats_jugador_partido s join partidos p on p.id = s.partido_id
        where s.temporada <> p.temporada or s.liga_id <> p.liga_id or s.fecha_utc <> p.fecha_utc
           or s.es_local <> (s.equipo_id = p.local_id)
           or s.rival_id <> case when s.es_local then p.visitante_id else p.local_id end
           or s.equipo_id not in (p.local_id, p.visitante_id)
        """
    ).fetchone()["n"]
    assert incoherentes == 0
    # concedidos = lo del rival, goles_2p = goles - goles_1p
    raros = conn.execute(
        """
        select count(*) as n from stats_equipo_partido a
        join stats_equipo_partido b on b.partido_id = a.partido_id and b.equipo_id = a.rival_id
        where a.goles_encajados <> b.goles or a.remates_concedidos is distinct from b.remates
           or a.corners_concedidos is distinct from b.corners or a.faltas_recibidas is distinct from b.faltas_cometidas
           or a.xga is distinct from b.xg or a.amarillas_rival is distinct from b.amarillas
           or a.goles_2p <> a.goles - a.goles_1p
        """
    ).fetchone()["n"]
    assert raros == 0


def test_stats_equipo_y_jugador(cargada, conn):
    rm = _id(conn, "equipos", "fotmob:8633")
    pid = _id(conn, "partidos", "fotmob:4800001")
    s = conn.execute(
        "select * from stats_equipo_partido where partido_id = %s and equipo_id = %s", (pid, rm)
    ).fetchone()
    assert (s["goles"], s["goles_encajados"], s["goles_1p"], s["goles_2p"]) == (2, 1, 1, 1)
    assert (s["xg"], s["xga"], s["posesion"]) == (Decimal("2.31"), Decimal("1.12"), Decimal("58.0"))
    assert (s["corners"], s["corners_1p"], s["corners_2p"], s["corners_concedidos"]) == (7, 3, 4, 4)
    assert (s["amarillas"], s["rojas"], s["amarillas_rival"], s["rojas_rival"]) == (2, 0, 3, 1)
    araujo = conn.execute(
        "select s.* , s.posicion::text as pos from stats_jugador_partido s join jugadores j on j.id = s.jugador_id "
        "where j.fuente_id = 'fotmob:1100003' and s.partido_id = %s",
        (pid,),
    ).fetchone()
    assert (araujo["minutos"], araujo["amarillas"], araujo["rojas"], araujo["es_titular"]) == (80, 2, 1, True)
    assert (araujo["es_local"], araujo["pos"]) == (False, "DEF")
    rodrygo = conn.execute(
        "select s.* from stats_jugador_partido s join jugadores j on j.id = s.jugador_id "
        "where j.fuente_id = 'fotmob:1280500' order by s.fecha_utc"
    ).fetchall()
    assert [(r["minutos"], r["es_titular"], r["goles"]) for r in rodrygo] == [(25, False, 1), (20, False, 0)]
    # sin fila para suplentes no utilizados
    lunin = conn.execute(
        "select count(*) as n from stats_jugador_partido s join jugadores j on j.id = s.jugador_id "
        "where j.fuente_id = 'fotmob:1500003'"
    ).fetchone()["n"]
    assert lunin == 0
    j = conn.execute(
        "select j.*, j.posicion::text as pos, e.fuente_id as eq from jugadores j join equipos e on e.id = j.equipo_id "
        "where j.fuente_id = 'fotmob:701154'"
    ).fetchone()
    assert (j["nombre"], j["pos"], j["dorsal"], j["eq"]) == ("Kylian Mbappé", "DEL", 9, "fotmob:8633")
    # partido sin stats: filas sólo con goles
    sin = conn.execute(
        "select goles, goles_1p, goles_2p, remates from stats_equipo_partido s join partidos p on p.id = s.partido_id "
        "where p.fuente_id = 'fotmob:4800002' order by s.es_local desc"
    ).fetchall()
    assert [tuple(r.values()) for r in sin] == [(1, 1, 0, None), (1, 0, 1, None)]


def test_onces_previstos(cargada, conn):
    filas = conn.execute(
        "select o.tipo::text as tipo, o.es_titular, o.prob_titular from partido_onces o "
        "join partidos p on p.id = o.partido_id where p.fuente_id = 'fotmob:4800003'"
    ).fetchall()
    assert len(filas) == 22
    assert all(f["tipo"] == "previsto" and f["es_titular"] and f["prob_titular"] is None for f in filas)


# =============================================================================
# Vistas
# =============================================================================
def test_v_equipo_temporada(cargada, conn):
    rm = _id(conn, "equipos", "fotmob:8633")
    filas = {
        r["condicion"]: r
        for r in conn.execute(
            "select * from v_equipo_temporada where equipo_id = %s and temporada = '2026-27'", (rm,)
        )
    }
    assert set(filas) == {"total", "local", "visitante"}
    t = filas["total"]
    assert t["partidos"] == 2
    assert (t["goles"], t["goles_encajados"], t["corners"]) == (
        Decimal("2.500"),
        Decimal("0.500"),
        Decimal("6.500"),
    )
    assert t["btts_rate"] == Decimal("0.500")
    assert t["tarjetas"] == Decimal("1.500")  # (2 + 1) / 2
    assert (filas["local"]["partidos"], filas["local"]["goles"]) == (1, Decimal("2.000"))
    assert (filas["visitante"]["partidos"], filas["visitante"]["goles"]) == (1, Decimal("3.000"))
    # Atlético sólo tiene un partido sin stats completas -> no aparece
    atm = _id(conn, "equipos", "fotmob:9906")
    assert (
        conn.execute("select count(*) as n from v_equipo_temporada where equipo_id = %s", (atm,)).fetchone()[
            "n"
        ]
        == 0
    )


def test_v_liga_medias(cargada, conn):
    laliga = _id(conn, "ligas", "fotmob:87")
    filas = {
        r["condicion"]: r
        for r in conn.execute(
            "select * from v_liga_medias where liga_id = %s and temporada = '2026-27'", (laliga,)
        )
    }
    t = filas["total"]
    assert t["filas"] == 4
    assert t["goles"] == Decimal("1.500")  # (2 + 1 + 0 + 3) / 4
    assert t["corners"] == Decimal("5.000")  # (7 + 4 + 3 + 6) / 4
    assert t["posesion"] == Decimal("50.000")
    assert (filas["local"]["filas"], filas["local"]["goles"]) == (2, Decimal("1.000"))
    assert (filas["visitante"]["filas"], filas["visitante"]["goles"]) == (2, Decimal("2.000"))


def test_v_arbitro_temporada(cargada, conn):
    smz = _id(conn, "arbitros", "fotmob:ref:1001000001")
    r = conn.execute("select * from v_arbitro_temporada where arbitro_id = %s", (smz,)).fetchone()
    assert r["temporada"] == "2026-27" and r["partidos"] == 2
    assert r["faltas_pp"] == Decimal("25.50")  # (12 + 14 + 15 + 10) / 2
    assert r["amarillas_pp"] == Decimal("4.50")  # (2 + 3 + 3 + 1) / 2
    assert r["rojas_pp"] == Decimal("0.500")
    assert r["tarjetas_pp"] == Decimal("5.00")
    assert (r["penaltis"], r["penaltis_pp"]) == (2, Decimal("1.000"))
    gil = _id(conn, "arbitros", "fotmob:ref:jesus-gil-manzano")
    assert (
        conn.execute(
            "select count(*) as n from v_arbitro_temporada where arbitro_id = %s", (gil,)
        ).fetchone()["n"]
        == 0
    )


# =============================================================================
# Resolución de líneas
# =============================================================================
def _linea(
    c, user, modo, tipo, mercado, linea, lado="mas", partido=None, jugador=None, equipo=None
) -> uuid.UUID:
    return c.execute(
        "insert into seguimiento_lineas (user_id, modo, partido_id, tipo_objetivo, jugador_id, equipo_id, mercado, "
        "linea, lado) values (%s, %s, %s, %s, %s, %s, %s, %s, %s) returning id",
        (user, modo, partido, tipo, jugador, equipo, mercado, linea, lado),
    ).fetchone()["id"]


def test_resolver_lineas_pendientes(cargada, conn, url_bd):
    user = uuid.uuid4()
    conn.execute("insert into auth.users (id) values (%s)", (user,))
    p1 = _id(conn, "partidos", "fotmob:4800001")
    p_incompleto = _id(conn, "partidos", "fotmob:4800002")
    rm, bar = _id(conn, "equipos", "fotmob:8633"), _id(conn, "equipos", "fotmob:8634")
    j = {n: _id(conn, "jugadores", f"fotmob:{x}") for n, x in {
        "vini": 1018424, "mbappe": 701154, "pedri": 1100007, "tchoua": 948153, "araujo": 1100003,
        "lunin": 1500003, "ceballos": 1500002, "carvajal": 1068090, "oblak": 1300001,
    }.items()}  # fmt: skip
    # jugador con fila pero 0 minutos (p. ej. entra en el descuento y la fuente da 0')
    conn.execute("update stats_jugador_partido set minutos = 0 where partido_id = %s and jugador_id = %s",
                 (p1, j["ceballos"]))  # fmt: skip
    L = lambda *a, **k: _linea(conn, user, "partido", *a, partido=k.pop("partido", p1), **k)  # noqa: E731
    casos = {
        # jugador
        L("jugador", "goles", 0.5, jugador=j["vini"]): ("verde", 1),
        L("jugador", "remates", 3.5, jugador=j["mbappe"]): ("verde", 4),
        L("jugador", "remates", 4.5, jugador=j["mbappe"]): ("rojo", 4),
        L("jugador", "faltas_cometidas", 1.5, "menos", jugador=j["pedri"]): ("verde", 1),
        L("jugador", "faltas_cometidas", 2.5, "menos", jugador=j["tchoua"]): ("rojo", 3),
        L("jugador", "tarjetas", 2.5, jugador=j["araujo"]): ("verde", 3),  # 2 amarillas + 1 roja
        L("jugador", "entradas", 3.0, jugador=j["carvajal"]): ("anulada", 3),  # push
        L("jugador", "goles_asistencias", 0.5, jugador=j["vini"]): ("verde", 1),
        L("jugador", "goles", 0.5, jugador=j["lunin"]): ("anulada", None),  # sin fila (no jugó)
        L("jugador", "remates", 0.5, jugador=j["ceballos"]): ("anulada", None),  # 0 minutos
        # equipo
        L("equipo", "corners", 6.5, equipo=rm): ("verde", 7),
        L("equipo", "tarjetas", 3.5, equipo=bar): ("verde", 4),
        L("equipo", "goles_1p", 1.5, "menos", equipo=rm): ("verde", 1),
        L("equipo", "remates_puerta", 3.5, equipo=bar): ("rojo", 3),
        # partido
        L("partido", "goles_total", 2.5): ("verde", 3),
        L("partido", "btts", 0.5): ("verde", 1),
        L("partido", "corners_total", 11.5, "menos"): ("verde", 11),
        L("partido", "tarjetas_total", 6.5, "menos"): ("verde", 6),
        L("partido", "faltas_total", 26.5): ("rojo", 26),
        L("partido", "goles_1p_total", 2.0): ("anulada", 2),
    }
    pendientes = {
        L("jugador", "goles", 0.5, jugador=j["oblak"], partido=p_incompleto),  # stats incompletas
        L("partido", "mercado_inexistente", 0.5),  # sin valor -> sigue pendiente
        _linea(conn, user, "radar", "jugador", "goles", 0.5, jugador=j["vini"], partido=p1),  # modo radar
    }
    db = BaseDatos.desde_url(url_bd)
    try:
        n = db.resolver_lineas()
        assert db.resolver_lineas() == 0  # idempotente
    finally:
        db.cerrar()
    assert n == len(casos)
    res = {
        r["id"]: r for r in conn.execute("select id, estado, valor_real, resuelta_en from seguimiento_lineas")
    }
    for lid, (estado, valor) in casos.items():
        assert res[lid]["estado"] == estado, (lid, res[lid])
        assert res[lid]["valor_real"] == (None if valor is None else Decimal(valor))
        assert res[lid]["resuelta_en"] is not None
    for lid in pendientes:
        assert res[lid]["estado"] == "pendiente"


def test_partido_cancelado_anula(cargada, conn, url_bd):
    user = uuid.uuid4()
    conn.execute("insert into auth.users (id) values (%s)", (user,))
    pid = _id(conn, "partidos", "fotmob:4800004")
    conn.execute("update partidos set estado = 'cancelado' where id = %s", (pid,))
    lid = _linea(conn, user, "partido", "partido", "goles_total", 2.5, partido=pid)
    db = BaseDatos.desde_url(url_bd)
    try:
        db.resolver_lineas()
    finally:
        db.cerrar()
    conn.execute("update partidos set estado = 'programado' where id = %s", (pid,))
    assert (
        conn.execute("select estado from seguimiento_lineas where id = %s", (lid,)).fetchone()["estado"]
        == "anulada"
    )


def test_mercados_python_coinciden_con_sql(cargada, conn):
    filas = conn.execute("select * from stats_jugador_partido limit 20").fetchall()
    for f in filas:
        for m in mercados.MERCADOS_JUGADOR:
            sql = conn.execute(
                "select valor_mercado_jugador(s, %s) as v from stats_jugador_partido s "
                "where partido_id = %s and jugador_id = %s",
                (m, f["partido_id"], f["jugador_id"]),
            ).fetchone()["v"]
            py = mercados.valor_mercado_jugador(f, m)
            assert (None if sql is None else float(sql)) == py, m
    for f in conn.execute("select * from stats_equipo_partido").fetchall():
        for m in mercados.MERCADOS_EQUIPO:
            sql = conn.execute(
                "select valor_mercado_equipo(s, %s) as v from stats_equipo_partido s "
                "where partido_id = %s and equipo_id = %s",
                (m, f["partido_id"], f["equipo_id"]),
            ).fetchone()["v"]
            py = mercados.valor_mercado_equipo(f, m)
            assert (None if sql is None else float(sql)) == py, m


# =============================================================================
# Golden compartido del resolver (docs/contratos/resolver_casos.json)
# =============================================================================
COLS_STATS_EQUIPO = ("goles", "goles_encajados", "goles_1p", "corners", "amarillas", "rojas",
                     "remates", "remates_puerta", "faltas_cometidas")  # fmt: skip
COLS_STATS_JUGADOR = ("minutos", "remates", "remates_puerta", "faltas_cometidas", "faltas_recibidas",
                      "entradas", "amarillas", "rojas", "goles", "asistencias")  # fmt: skip


def _cargar_golden(c, doc) -> tuple[dict[str, uuid.UUID], dict[str, dict[int, int]]]:
    """Inserta las entidades/stats/líneas del golden con ids reales. Devuelve
    ``{id_caso: id_linea}`` y el mapa de ids simbólicos → reales por tipo."""
    fecha, temporada = datetime(2026, 12, 13, 20, 0, tzinfo=UTC), "2026-27"
    liga = c.execute(
        "insert into ligas (slug, nombre, pais, nivel, fuente_id) values "
        "('golden', 'Golden', 'XX', 1, 'test:golden') returning id"
    ).fetchone()["id"]
    ids: dict[str, dict[int, int]] = {"equipo": {}, "jugador": {}, "partido": {}}
    for e in doc["equipos"]:
        ids["equipo"][e] = c.execute(
            "insert into equipos (fuente_id, nombre, liga_id) values (%s, %s, %s) returning id",
            (f"test:eq:{e}", f"Equipo {e}", liga),
        ).fetchone()["id"]
    for j in doc["jugadores"]:
        ids["jugador"][j["id"]] = c.execute(
            "insert into jugadores (fuente_id, nombre, equipo_id) values (%s, %s, %s) returning id",
            (f"test:j:{j['id']}", f"Jugador {j['id']}", ids["equipo"][j["equipo_id"]]),
        ).fetchone()["id"]
    partidos = {p["id"]: p for p in doc["partidos"]}
    for p in doc["partidos"]:
        ids["partido"][p["id"]] = c.execute(
            "insert into partidos (fuente_id, liga_id, temporada, fecha_utc, estado, local_id, visitante_id, "
            "stats_completas) values (%s, %s, %s, %s, %s, %s, %s, %s) returning id",
            (f"test:p:{p['id']}", liga, temporada, fecha, p["estado"], ids["equipo"][p["local_id"]],
             ids["equipo"][p["visitante_id"]], p["stats_completas"]),
        ).fetchone()["id"]  # fmt: skip

    def contexto(partido_id: int, equipo_id: int) -> tuple:
        p = partidos[partido_id]
        es_local = p["local_id"] == equipo_id
        rival = p["visitante_id"] if es_local else p["local_id"]
        return ids["partido"][partido_id], ids["equipo"][equipo_id], ids["equipo"][rival], es_local

    for s in doc["statsEquipo"]:
        pid, eid, rid, es_local = contexto(s["partido_id"], s["equipo_id"])
        c.execute(
            f"insert into stats_equipo_partido (partido_id, equipo_id, rival_id, es_local, temporada, liga_id, "
            f"fecha_utc, {', '.join(COLS_STATS_EQUIPO)}) values ({', '.join(['%s'] * (7 + len(COLS_STATS_EQUIPO)))})",
            (pid, eid, rid, es_local, temporada, liga, fecha, *(s.get(k) for k in COLS_STATS_EQUIPO)),
        )
    for s in doc["statsJugador"]:
        pid, eid, rid, es_local = contexto(s["partido_id"], s["equipo_id"])
        c.execute(
            f"insert into stats_jugador_partido (partido_id, jugador_id, equipo_id, rival_id, liga_id, temporada, "
            f"fecha_utc, es_local, es_titular, {', '.join(COLS_STATS_JUGADOR)}) "
            f"values ({', '.join(['%s'] * (9 + len(COLS_STATS_JUGADOR)))})",
            (pid, ids["jugador"][s["jugador_id"]], eid, rid, liga, temporada, fecha, es_local, True,
             *(s.get(k) for k in COLS_STATS_JUGADOR)),
        )  # fmt: skip
    user = uuid.uuid4()
    c.execute("insert into auth.users (id) values (%s)", (user,))
    lineas = {}
    for caso in doc["casos"]:
        lineas[caso["id"]] = c.execute(
            "insert into seguimiento_lineas (user_id, modo, partido_id, tipo_objetivo, jugador_id, equipo_id, "
            "mercado, linea, lado, estado) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) returning id",
            (user, caso["modo"], ids["partido"][caso["partido_id"]], caso["tipo_objetivo"],
             ids["jugador"].get(caso["jugador_id"]), ids["equipo"].get(caso["equipo_id"]),
             caso["mercado"], caso["linea"], caso["lado"], caso["estado"]),
        ).fetchone()["id"]  # fmt: skip
    return lineas, ids


def test_resolver_golden_compartido(servidor):
    """El resolver SQL (todas las migraciones) produce exactamente lo que fija el golden,
    que también recorren la réplica Python (test_contratos.py) y la web (vitest)."""
    doc = cargar_casos()
    with base_datos_temporal(servidor) as url:
        preparar_supabase(url)
        _migrar(url)
        with psycopg.connect(url, autocommit=True, row_factory=dict_row) as c:
            lineas, ids = _cargar_golden(c, doc)
            n = c.execute("select resolver_lineas_pendientes() as n").fetchone()["n"]
            assert c.execute("select resolver_lineas_pendientes() as n").fetchone()["n"] == 0  # idempotente
            res = {
                r["id"]: r
                for r in c.execute("select id, estado, valor_real, resuelta_en from seguimiento_lineas")
            }
            for caso in doc["casos"]:
                r = res[lineas[caso["id"]]]
                esperado = caso["esperado"]
                obtenido = (r["estado"], None if r["valor_real"] is None else float(r["valor_real"]))
                assert obtenido == (esperado["estado"], esperado["valor_real"]), (caso["id"], caso["nota"])
            resueltas = [
                x
                for x in doc["casos"]
                if x["estado"] == "pendiente" and x["esperado"]["estado"] != "pendiente"
            ]
            assert n == len(resueltas)
            # la réplica Python da lo mismo que SQL caso a caso
            py = resolver_python(doc)
            for caso in doc["casos"]:
                r = res[lineas[caso["id"]]]
                assert py[caso["id"]] == (
                    r["estado"],
                    None if r["valor_real"] is None else float(r["valor_real"]),
                ), caso["id"]
            # btts_rate ignora los partidos con marcador desconocido
            for v in doc["v_equipo_temporada"]:
                fila = c.execute(
                    "select partidos, btts_rate from v_equipo_temporada where equipo_id = %s and condicion = %s",
                    (ids["equipo"][v["equipo_id"]], v["condicion"]),
                ).fetchone()
                assert fila["partidos"] == v["partidos"], v
                assert float(fila["btts_rate"]) == pytest.approx(v["btts_rate"], abs=1e-3), v
            # claves de mercado de las funciones realmente instaladas == Python
            cuerpos = {
                f: c.execute("select pg_get_functiondef(%s::regprocedure) as d", (firma,)).fetchone()["d"]
                for f, firma in (
                    ("valor_mercado_jugador", "valor_mercado_jugador(stats_jugador_partido, text)"),
                    ("valor_mercado_equipo", "valor_mercado_equipo(stats_equipo_partido, text)"),
                    ("resolver_lineas_pendientes", "resolver_lineas_pendientes()"),
                )
            }
            sql = claves_sql(cuerpos)
            assert sql["MERCADOS_JUGADOR"] == list(mercados.MERCADOS_JUGADOR)
            assert sql["MERCADOS_EQUIPO"] == list(mercados.MERCADOS_EQUIPO)
            assert sql["MERCADOS_PARTIDO"] == list(mercados.MERCADOS_PARTIDO)


# =============================================================================
# RLS
# =============================================================================
def test_rls_anon(cargada, url_bd):
    with psycopg.connect(url_bd) as c:
        c.execute("set role anon")
        for t in TABLAS_STATS:
            assert c.execute(f"select count(*) from {t}").fetchone()[0] > 0, t
        for v in ("v_equipo_temporada", "v_liga_medias", "v_arbitro_temporada", "v_estado_sync"):
            assert c.execute(f"select count(*) from {v}").fetchone()[0] > 0, v
        estado = c.execute(
            "select estado::text from v_estado_sync v join ligas l on l.id = v.liga_id where l.slug = 'laliga'"
        ).fetchone()[0]
        assert estado == "ok"
    casos_denegados = [
        "insert into ligas (slug, nombre, pais, nivel, fuente_id) values ('x', 'x', 'x', 1, 'x:1')",
        "update partidos set goles_local = 9",
        "delete from stats_jugador_partido",
        "insert into arbitros (fuente_id, nombre) values ('fotmob:ref:x', 'x')",
        "select * from seguimiento_lineas",
        "select * from sync_log",
        "select * from preferencias_usuario",
        "select resolver_lineas_pendientes()",
    ]
    for sql in casos_denegados:
        with psycopg.connect(url_bd) as c:
            c.execute("set role anon")
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                c.execute(sql)


def test_rls_authenticated_solo_ve_lo_suyo(cargada, url_bd, conn):
    a, b = uuid.uuid4(), uuid.uuid4()
    conn.execute("insert into auth.users (id) values (%s), (%s)", (a, b))
    vini = _id(conn, "jugadores", "fotmob:1018424")
    _linea(conn, a, "radar", "jugador", "remates", 1.5, jugador=vini)
    _linea(conn, b, "radar", "jugador", "remates", 2.5, jugador=vini)
    with psycopg.connect(url_bd) as c:
        c.execute("set role authenticated")
        c.execute("select set_config('request.jwt.claim.sub', %s, true)", (str(a),))
        filas = c.execute("select user_id, linea from seguimiento_lineas").fetchall()
        assert filas == [(a, Decimal("1.5"))]
        c.execute(
            "insert into seguimiento_lineas (user_id, modo, tipo_objetivo, jugador_id, mercado, linea) "
            "values (%s, 'radar', 'jugador', %s, 'goles', 0.5)",
            (a, vini),
        )
        with pytest.raises(psycopg.errors.InsufficientPrivilege):  # RLS: no puede escribir por otro
            c.execute(
                "insert into seguimiento_lineas (user_id, modo, tipo_objetivo, jugador_id, mercado, linea) "
                "values (%s, 'radar', 'jugador', %s, 'goles', 0.5)",
                (b, vini),
            )
    with psycopg.connect(url_bd) as c:
        c.execute("set role authenticated")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            c.execute("insert into partidos (fuente_id) values ('x')")


# =============================================================================
# Onces (tarea de día de partido)
# =============================================================================
def test_onces_oficiales(cargada, url_bd, falso, conn):
    oficial = copy.deepcopy(cargar("fotmob_match_4800003.json"))
    lu = oficial["content"]["lineup"]
    lu["lineupType"] = "standard"
    bar = lu["homeTeam"]
    olmo = {
        "id": 1100013,
        "name": "Dani Olmo",
        "shirtNumber": "20",
        "usualPlayingPositionId": 2,
        "positionId": 76,
    }
    gavi = next(p for p in bar["starters"] if p["id"] == 1100008)
    bar["starters"] = [olmo if p["id"] == 1100008 else p for p in bar["starters"] if p["id"] != 1100010]
    bar["starters"].append(
        {"id": 1100012, "name": "Ferran Torres", "shirtNumber": "7", "usualPlayingPositionId": 3}
    )
    bar["subs"] = [gavi]  # Gavi al banquillo; Raphinha (1100010) fuera de la convocatoria
    falso.partidos["4800003"] = oficial
    try:
        # fuera de ventana: nada que hacer
        res = _ejecutar(url_bd, falso, jobs.onces, 60, ahora=datetime(2026, 12, 20, 12, 0, tzinfo=UTC))
        assert res["candidatos"] == 0
        res = _ejecutar(url_bd, falso, jobs.onces, 60, ahora=datetime(2026, 12, 20, 19, 15, tzinfo=UTC))
        assert res["candidatos"] == 1
        (r,) = res["ligas"]
        assert r["estado"] == "ok" and r["detalle"]["oficiales"] == ["fotmob:4800003"]
        pid = _id(conn, "partidos", "fotmob:4800003")
        assert (
            conn.execute("select tipo_once::text as t from partidos where id = %s", (pid,)).fetchone()["t"]
            == "oficial"
        )
        bar_id = _id(conn, "equipos", "fotmob:8634")
        filas = {
            f["fuente_id"]: f
            for f in conn.execute(
                "select j.fuente_id, o.es_titular, o.tipo::text as tipo, o.prob_titular from partido_onces o "
                "join jugadores j on j.id = o.jugador_id where o.partido_id = %s and o.equipo_id = %s",
                (pid, bar_id),
            )
        }
        assert len(filas) == 12 and all(f["tipo"] == "oficial" for f in filas.values())
        assert filas["fotmob:1100013"]["es_titular"] is True
        assert filas["fotmob:1100008"]["es_titular"] is False and filas["fotmob:1100008"]["prob_titular"] == 0
        assert "fotmob:1100010" not in filas  # el previsto que no fue convocado desaparece
        # el once del rival sigue (previsto -> oficial también para él)
        atm = conn.execute(
            "select count(*) as n from partido_onces o join equipos e on e.id = o.equipo_id "
            "where o.partido_id = %s and e.fuente_id = 'fotmob:9906' and o.tipo = 'oficial'",
            (pid,),
        ).fetchone()["n"]
        assert atm == 11
        sl = conn.execute(
            "select estado::text as e from sync_log where tarea = 'onces' order by id desc limit 1"
        ).fetchone()
        assert sl["e"] == "ok"
        # ya oficial: la tarea no vuelve a pedirlo, y un previsto posterior no lo degrada
        res = _ejecutar(url_bd, falso, jobs.onces, 60, ahora=datetime(2026, 12, 20, 19, 30, tzinfo=UTC))
        assert res["candidatos"] == 0
        db = BaseDatos.desde_url(url_bd)
        try:
            laliga = _id(conn, "ligas", "fotmob:87")
            r = db.guardar_detalle(parsear_detalle(cargar("fotmob_match_4800003.json")), laliga, True)
        finally:
            db.cerrar()
        assert r.tipo_once == "oficial"
        tipos = conn.execute(
            "select distinct tipo::text as t from partido_onces where partido_id = %s", (pid,)
        ).fetchall()
        assert [t["t"] for t in tipos] == ["oficial"]
    finally:
        falso.partidos["4800003"] = cargar("fotmob_match_4800003.json")


# =============================================================================
# Backfill (temporada anterior)
# =============================================================================
def test_backfill_temporada_anterior(cargada, url_bd, falso, conn):
    liga = cargar("fotmob_league_87.json")
    liga["details"]["selectedSeason"] = "2025/2026"
    base = liga["fixtures"]["allMatches"][3]  # Real Madrid - Barcelona
    m1 = copy.deepcopy(base) | {"id": "4700001", "round": 26}
    m1["status"] = copy.deepcopy(base["status"]) | {"utcTime": "2026-03-01T20:00:00.000Z"}
    m2 = copy.deepcopy(m1) | {"id": "4700002"}  # sin detalle -> 404
    liga["fixtures"]["allMatches"] = [m1, m2]
    falso.ligas[("87", "2025/2026")] = liga
    det = cargar("fotmob_match_4800001.json")
    det["general"].update(matchId="4700001", parentLeagueSeason="2025/2026", matchRound="26")
    det["header"]["status"]["utcTime"] = "2026-03-01T20:00:00.000Z"
    falso.partidos["4700001"] = det
    # "fichaje" en la temporada actual: Mbappé figura en el Barcelona
    mbappe = _id(conn, "jugadores", "fotmob:701154")
    bar = _id(conn, "equipos", "fotmob:8634")
    conn.execute("update jugadores set equipo_id = %s where id = %s", (bar, mbappe))

    res = _ejecutar(url_bd, falso, jobs.backfill, "2025-26", liga="laliga")
    (r,) = res["ligas"]
    assert r["estado"] == "parcial" and r["nuevos"] == 1
    assert r["detalle"]["pendientes"] == 2 and r["detalle"]["restantes"] == 1
    p = conn.execute(
        "select temporada, stats_completas, jornada from partidos where fuente_id = 'fotmob:4700001'"
    ).fetchone()
    assert (p["temporada"], p["stats_completas"], p["jornada"]) == ("2025-26", True, 26)
    n = conn.execute(
        "select count(*) as n from stats_jugador_partido where temporada = '2025-26'"
    ).fetchone()["n"]
    assert n == 27
    # una temporada pasada no deshace el equipo actual del jugador
    assert (
        conn.execute("select equipo_id from jugadores where id = %s", (mbappe,)).fetchone()["equipo_id"]
        == bar
    )
    # reanudable: la segunda vez sólo reintenta lo que falta
    antes = _conteos_dict(conn)
    res = _ejecutar(url_bd, falso, jobs.backfill, "2025-26", liga="laliga")
    (r,) = res["ligas"]
    assert r["nuevos"] == 0 and r["detalle"]["pendientes"] == 1
    assert _conteos_dict(conn) == antes
    # --forzar recarga también los completos, sin duplicar
    res = _ejecutar(url_bd, falso, jobs.backfill, "2025-26", True, liga="laliga")
    assert res["ligas"][0]["nuevos"] == 1
    assert _conteos_dict(conn) == antes
    sl = conn.execute("select count(*) as n from sync_log where tarea = 'backfill'").fetchone()["n"]
    assert sl == 3
    # la temporada actual sigue intacta en las vistas
    rm = _id(conn, "equipos", "fotmob:8633")
    t = conn.execute(
        "select partidos from v_equipo_temporada where equipo_id = %s and temporada = '2026-27' "
        "and condicion = 'total'",
        (rm,),
    ).fetchone()
    assert t["partidos"] == 2


def _conteos_dict(c) -> dict[str, int]:
    return {t: c.execute(f"select count(*) as n from {t}").fetchone()["n"] for t in TABLAS}


# =============================================================================
# CLI de extremo a extremo (seed + resolver) contra la BD
# =============================================================================
def test_cli_seed_y_resolver(url_bd, monkeypatch, capsys):
    from futbol_etl import cli

    monkeypatch.setenv("SUPABASE_DB_URL", url_bd)
    assert cli.main(["seed", "--log-format", "json"]) == 0
    assert cli.main(["resolver", "--log-format", "json"]) == 0
    assert cli.main(["migrar", "--log-format", "json"]) == 0
    capsys.readouterr()
    with psycopg.connect(url_bd) as c:
        assert c.execute("select count(*) from ligas").fetchone()[0] == 7


# =============================================================================
# Robustez de la capa de BD
# =============================================================================
def test_reconexion_tras_corte(url_bd, conn):
    db = BaseDatos.desde_url(url_bd)
    try:
        pid = db.conn.info.backend_pid
        conn.execute("select pg_terminate_backend(%s)", (pid,))
        db.asegurar_conexion()
        assert db.conn.info.backend_pid != pid
        assert db.ligas(slug="laliga")[0].fuente_id == "fotmob:87"
    finally:
        db.cerrar()


def test_calendario_con_ids_repetidos_no_rompe_el_upsert(cargada, url_bd, conn):
    from futbol_etl.providers.fotmob import parsear_calendario

    data = cargar("fotmob_league_87.json")
    data["fixtures"]["allMatches"].append(copy.deepcopy(data["fixtures"]["allMatches"][0]))
    cal = parsear_calendario(data, "fotmob:87")
    antes = conn.execute("select count(*) as n from partidos").fetchone()["n"]
    db = BaseDatos.desde_url(url_bd)
    try:
        ids = db.guardar_calendario(cal, _id(conn, "ligas", "fotmob:87"), actualizar_refs=True)
    finally:
        db.cerrar()
    assert len(ids) == 7
    assert conn.execute("select count(*) as n from partidos").fetchone()["n"] == antes


def test_temporada_y_desnormalizados_siguen_al_calendario(cargada, url_bd, conn):
    """El detalle no cambia la temporada que fijó el calendario, y si el calendario mueve
    un partido ya cargado, las columnas desnormalizadas de las stats le siguen."""
    from futbol_etl.providers.fotmob import parsear_calendario

    pid = _id(conn, "partidos", "fotmob:4800001")
    liga_id = _id(conn, "ligas", "fotmob:87")
    original = conn.execute("select temporada, fecha_utc from partidos where id = %s", (pid,)).fetchone()
    db = BaseDatos.desde_url(url_bd)
    try:
        d = parsear_detalle(cargar("fotmob_match_4800001.json"), "fotmob:4800001")
        d.temporada = "2027-28"  # p. ej. una temporada deducida (mal) de la fecha
        db.guardar_detalle(d, liga_id, actualizar_refs=False)
        fila = conn.execute("select temporada from partidos where id = %s", (pid,)).fetchone()
        assert fila["temporada"] == original["temporada"]
        for t in ("stats_equipo_partido", "stats_jugador_partido"):
            temporadas = conn.execute(f"select distinct temporada from {t} where partido_id = %s", (pid,))
            assert [r["temporada"] for r in temporadas] == [original["temporada"]]

        data = cargar("fotmob_league_87.json")
        partido = next(m for m in data["fixtures"]["allMatches"] if str(m.get("id")) == "4800001")
        utc_original = partido["status"]["utcTime"]
        partido["status"]["utcTime"] = "2026-12-01T18:00:00Z"
        db.guardar_calendario(parsear_calendario(data, "fotmob:87"), liga_id, actualizar_refs=False)
        nueva = datetime(2026, 12, 1, 18, tzinfo=UTC)
        for t in ("stats_equipo_partido", "stats_jugador_partido"):
            fechas = conn.execute(f"select distinct fecha_utc from {t} where partido_id = %s", (pid,))
            assert [r["fecha_utc"] for r in fechas] == [nueva]

        partido["status"]["utcTime"] = utc_original  # deja la BD como estaba
        db.guardar_calendario(parsear_calendario(data, "fotmob:87"), liga_id, actualizar_refs=False)
        for t in ("stats_equipo_partido", "stats_jugador_partido"):
            fechas = conn.execute(f"select distinct fecha_utc from {t} where partido_id = %s", (pid,))
            assert [r["fecha_utc"] for r in fechas] == [original["fecha_utc"]]
    finally:
        db.cerrar()


# =============================================================================
# Re-cargas: parciales no borran ni degradan; completas limpian filas obsoletas
# =============================================================================
def _poner_minutos(data: dict, jugador_id: str, minutos: int) -> None:
    for grupo in data["content"]["playerStats"][jugador_id]["stats"]:
        for item in grupo["stats"].values():
            if item.get("key") == "minutes_played":
                item["stat"]["value"] = minutos


def _filas(conn, tabla: str, pid: int) -> list[dict]:
    return conn.execute(f"select * from {tabla} where partido_id = %s order by 2", (pid,)).fetchall()


def test_recarga_parcial_no_anula_datos_y_completa_limpia_obsoletos(cargada, url_bd, conn):
    pid = _id(conn, "partidos", "fotmob:4800001")
    liga = _id(conn, "ligas", "fotmob:87")
    partido_antes = conn.execute(
        "select goles_local, goles_visitante, goles_local_1p, goles_visitante_1p, penaltis_local, "
        "penaltis_visitante, arbitro_id, stats_completas, tipo_once::text from partidos where id = %s",
        (pid,),
    ).fetchone()
    eq_antes, ju_antes = _filas(conn, "stats_equipo_partido", pid), _filas(conn, "stats_jugador_partido", pid)
    assert len(eq_antes) == 2 and len(ju_antes) > 20
    db = BaseDatos.desde_url(url_bd)
    try:
        # 1) respuesta parcial: sin stats de equipo, sin playerStats, sin eventos ni árbitro
        parcial = cargar("fotmob_match_4800001.json")
        for k in ("stats", "playerStats"):
            parcial["content"].pop(k)
        parcial["content"]["matchFacts"]["events"] = None
        parcial["content"]["matchFacts"]["infoBox"].pop("Referee", None)
        d = parsear_detalle(parcial, "fotmob:4800001")
        assert not d.stats_completas
        r = db.guardar_detalle(d, liga, actualizar_refs=False)
        assert r.stats_completas is True  # monótono
        assert _filas(conn, "stats_equipo_partido", pid) == eq_antes  # nada se pone a NULL
        assert _filas(conn, "stats_jugador_partido", pid) == ju_antes  # nada se borra
        assert (
            conn.execute(
                "select goles_local, goles_visitante, goles_local_1p, goles_visitante_1p, penaltis_local, "
                "penaltis_visitante, arbitro_id, stats_completas, tipo_once::text from partidos where id = %s",
                (pid,),
            ).fetchone()
            == partido_antes
        )

        # 2) respuesta completa en la que la fuente corrige a 0 los minutos de un suplente
        completo = cargar("fotmob_match_4800001.json")
        d0 = parsear_detalle(completo, "fotmob:4800001")
        suplente = next(j for j in d0.jugadores if j.minutos and not j.es_titular)
        ext = suplente.jugador.fuente_id.split(":")[1]
        _poner_minutos(completo, ext, 0)
        db.guardar_detalle(parsear_detalle(completo, "fotmob:4800001"), liga, actualizar_refs=False)
        quedan = {
            r["fuente_id"]
            for r in conn.execute(
                "select j.fuente_id from stats_jugador_partido s join jugadores j on j.id = s.jugador_id "
                "where s.partido_id = %s",
                (pid,),
            )
        }
        assert suplente.jugador.fuente_id not in quedan
        assert len(quedan) == len(ju_antes) - 1

        # 3) volver a cargar el original deja exactamente lo que había
        db.guardar_detalle(parsear_detalle(cargar("fotmob_match_4800001.json")), liga, actualizar_refs=False)
        assert _filas(conn, "stats_jugador_partido", pid) == ju_antes
        assert _filas(conn, "stats_equipo_partido", pid) == eq_antes
    finally:
        db.cerrar()


def test_partido_en_juego_no_escribe_stats(cargada, url_bd, conn):
    vivo = cargar("fotmob_match_4800001.json")
    vivo["general"].update(matchId="4899999", finished=False, started=True)
    vivo["header"]["status"].update(finished=False, started=True, reason=None, liveTime={"short": "60'"})
    liga = _id(conn, "ligas", "fotmob:87")
    db = BaseDatos.desde_url(url_bd)
    try:
        d = parsear_detalle(vivo, "fotmob:4899999")
        assert d.estado == "en_juego"
        r = db.guardar_detalle(d, liga, actualizar_refs=False)
        assert (r.filas_equipo, r.filas_jugador, r.stats_completas) == (0, 0, False)
        p = conn.execute(
            "select estado::text as e, goles_local_1p, penaltis_local, stats_completas from partidos where id = %s",
            (r.partido_id,),
        ).fetchone()
        assert p == {
            "e": "en_juego",
            "goles_local_1p": None,
            "penaltis_local": None,
            "stats_completas": False,
        }
        for t in ("stats_equipo_partido", "stats_jugador_partido"):
            assert not _filas(conn, t, r.partido_id)
    finally:
        conn.execute("delete from partidos where fuente_id = 'fotmob:4899999'")
        db.cerrar()


# =============================================================================
# Onces previstos que cambian: los jugadores que salen del previsto desaparecen
# =============================================================================
def test_once_previsto_actualizado_quita_jugadores_obsoletos(cargada, url_bd, conn):
    pid = _id(conn, "partidos", "fotmob:4800003")
    liga = _id(conn, "ligas", "fotmob:87")
    conn.execute("delete from partido_onces where partido_id = %s", (pid,))
    conn.execute("update partidos set tipo_once = 'ninguno' where id = %s", (pid,))
    db = BaseDatos.desde_url(url_bd)
    try:
        a = cargar("fotmob_match_4800003.json")
        assert a["content"]["lineup"]["lineupType"] == "predicted"
        r = db.guardar_detalle(parsear_detalle(a), liga, actualizar_refs=False)
        assert (r.tipo_once, r.filas_once) == ("previsto", 22)
        b = copy.deepcopy(a)
        home = b["content"]["lineup"]["homeTeam"]
        fuera = home["starters"][-1]["id"]
        home["starters"][-1] = {"id": 1100099, "name": "Canterano", "usualPlayingPositionId": 2}
        db.guardar_detalle(parsear_detalle(b), liga, actualizar_refs=False)
        db.guardar_detalle(parsear_detalle(b), liga, actualizar_refs=False)  # idempotente
        ids = {
            r["fuente_id"]: r["tipo"]
            for r in conn.execute(
                "select j.fuente_id, o.tipo::text as tipo from partido_onces o join jugadores j on j.id = o.jugador_id "
                "where o.partido_id = %s",
                (pid,),
            )
        }
        assert len(ids) == 22 and set(ids.values()) == {"previsto"}
        assert f"fotmob:{fuera}" not in ids and "fotmob:1100099" in ids
    finally:
        db.cerrar()


def test_onces_liga_explicita_aunque_inactiva(cargada, url_bd, conn):
    conn.execute("update ligas set activa = false where slug = 'laliga'")
    db = BaseDatos.desde_url(url_bd)
    try:
        desde, hasta = datetime(2027, 1, 10, 14, tzinfo=UTC), datetime(2027, 1, 10, 15, tzinfo=UTC)
        assert db.partidos_para_onces(desde, hasta) == []
        (fila,) = db.partidos_para_onces(desde, hasta, "laliga")
        assert fila["fuente_id"] == "fotmob:4800004"
    finally:
        conn.execute("update ligas set activa = true where slug = 'laliga'")
        db.cerrar()


# =============================================================================
# Diaria: un detalle que nunca llegó a cargarse (ejecución interrumpida) se recupera
# =============================================================================
def test_diaria_recupera_partido_solo_de_calendario(cargada, url_bd, falso, conn):
    pid = _id(conn, "partidos", "fotmob:4800005")
    # simula una ejecución cortada tras guardar el calendario: el partido figura como
    # finalizado pero sin detalle (ni stats) y no hay sync_log que lo mencione
    conn.execute("delete from stats_equipo_partido where partido_id = %s", (pid,))
    conn.execute("delete from stats_jugador_partido where partido_id = %s", (pid,))
    conn.execute("update partidos set stats_completas = false where id = %s", (pid,))
    res = _ejecutar(url_bd, falso, jobs.diaria, liga="laliga")
    (r,) = res["ligas"]
    assert r["nuevos"] == 1 and r["estado"] == "ok"
    assert conn.execute("select stats_completas from partidos where id = %s", (pid,)).fetchone()[
        "stats_completas"
    ]
    assert len(_filas(conn, "stats_equipo_partido", pid)) == 2
    # el incompleto de siempre (4800002) es reintento, nunca "nuevo" otra vez
    assert r["reintentados"] == 1 and r["detalle"]["incompletos"] == ["fotmob:4800002"]


def test_corte_de_conexion_a_mitad_de_liga_no_tumba_el_resto(cargada, url_bd, falso, conn):
    """Si el pooler corta la conexión entre dos partidos, los siguientes se guardan igual."""
    db = BaseDatos.desde_url(url_bd)
    original = falso.proveedor

    class ProveedorQueCorta:
        def __init__(self, real):
            self.real, self.nombre, self.n = real, real.nombre, 0

        def calendario_liga(self, *a, **k):
            return self.real.calendario_liga(*a, **k)

        def detalle_partido(self, fid):
            self.n += 1
            if self.n == 2:  # corta la conexión de la BD justo antes del 2º partido
                conn.execute("select pg_terminate_backend(%s)", (db.conn.info.backend_pid,))
            return self.real.detalle_partido(fid)

        def cerrar(self):
            self.real.cerrar()

    try:
        ctx = jobs.Contexto(
            _config(url_bd),
            ProveedorQueCorta(original()),  # type: ignore[arg-type]
            db,
            jobs.Opciones(ahora=AHORA, liga="laliga"),
        )
        res = jobs.backfill(ctx, "2026-27", forzar=True)
    finally:
        db.cerrar()
    (r,) = res["ligas"]
    assert [f["partido"] for f in r["detalle"]["fallidos"]] == ["fotmob:4800007"]  # sólo el 404
    assert r["nuevos"] == 3  # 4800005, 4800001 y 4800002 se guardan pese al corte


def test_recarga_completa_no_borra_jugadores_ausentes_de_la_respuesta(cargada, url_bd, conn):
    """Si la fuente omite por completo a un jugador (ni alineación ni playerStats), su fila
    previa se conserva: sólo se borra a quien la respuesta da explícitamente como no jugado."""
    pid = _id(conn, "partidos", "fotmob:4800001")
    liga = _id(conn, "ligas", "fotmob:87")
    antes = _filas(conn, "stats_jugador_partido", pid)
    data = cargar("fotmob_match_4800001.json")
    d0 = parsear_detalle(copy.deepcopy(data), "fotmob:4800001")
    suplente = next(j for j in d0.jugadores if j.minutos and not j.es_titular)
    ext = int(suplente.jugador.fuente_id.split(":")[1])
    data["content"]["playerStats"].pop(str(ext))
    for eq in ("homeTeam", "awayTeam"):
        lu = data["content"]["lineup"][eq]
        lu["subs"] = [p for p in lu["subs"] if p["id"] != ext]
    d = parsear_detalle(data, "fotmob:4800001")
    assert d.stats_completas and suplente.jugador.fuente_id not in {j.jugador.fuente_id for j in d.jugadores}
    db = BaseDatos.desde_url(url_bd)
    try:
        db.guardar_detalle(d, liga, actualizar_refs=False)
    finally:
        db.cerrar()
    assert _filas(conn, "stats_jugador_partido", pid) == antes
