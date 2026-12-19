"""Tareas en modo --dry-run (sin BD) y CLI."""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pytest

from futbol_etl import cli, jobs
from futbol_etl.config import Config, ConfigHttp

AHORA = datetime(2026, 12, 19, 5, 30, tzinfo=UTC)


def _config() -> Config:
    return Config(
        db_url=None, proveedor="fotmob", http=ConfigHttp(), fotmob_base_url="https://www.fotmob.com/api"
    )


def _ctx(fotmob_falso, **opc) -> jobs.Contexto:
    return jobs.Contexto(
        config=_config(),
        proveedor=fotmob_falso.proveedor(),
        db=None,
        opciones=jobs.Opciones(dry_run=True, ahora=AHORA, **opc),
    )


def test_diaria_dry_run_una_liga_falla_y_las_demas_siguen(fotmob_falso):
    fotmob_falso.ligas[("47", None)] = 503  # Premier caída
    res = jobs.diaria(_ctx(fotmob_falso))
    por_liga = {r["liga"]: r for r in res["ligas"]}
    assert len(por_liga) == 7
    assert por_liga["premier-league"]["estado"] == "error"
    assert "503" in por_liga["premier-league"]["detalle"]["error"]
    # Serie A etc. no tienen fixture -> 404 -> error; LaLiga se procesa igualmente
    laliga = por_liga["laliga"]
    assert laliga["estado"] == "parcial"  # 4800007 no existe (404)
    assert laliga["nuevos"] == 3
    assert laliga["detalle"]["incompletos"] == ["fotmob:4800002"]
    assert laliga["detalle"]["proximos"] == 1 and laliga["detalle"]["proximos_con_once"] == 1
    assert [f["partido"] for f in laliga["detalle"]["fallidos"]] == ["fotmob:4800007"]
    assert res["lineas_resueltas"] is None


def test_diaria_dry_run_limite_y_liga(fotmob_falso):
    res = jobs.diaria(_ctx(fotmob_falso, liga="laliga", limite=2))
    (laliga,) = res["ligas"]
    assert laliga["detalle"]["omitidos_por_limite"] == 3
    assert laliga["nuevos"] == 1  # 4800007 (falla) + 4800005
    peticiones = [r.url.path for r in fotmob_falso.peticiones]
    assert peticiones.count("/api/matchDetails") == 2


def test_liga_desconocida(fotmob_falso):
    with pytest.raises(ValueError, match="liga desconocida"):
        jobs.diaria(_ctx(fotmob_falso, liga="no-existe"))


def test_onces_dry_run_consulta_calendario(fotmob_falso):
    ctx = _ctx(fotmob_falso, liga="laliga")
    ctx.opciones.ahora = datetime(2026, 12, 20, 19, 10, tzinfo=UTC)
    res = jobs.onces(ctx, 60)
    assert res["candidatos"] == 1
    (r,) = res["ligas"]
    assert r["detalle"]["previstos"] == ["fotmob:4800003"]


def test_backfill_dry_run(fotmob_falso):
    res = jobs.backfill(_ctx(fotmob_falso, liga="laliga"), "2026-27")
    (r,) = res["ligas"]
    assert r["detalle"]["pendientes"] == 4 and r["nuevos"] == 3 and r["estado"] == "parcial"
    # temporada que el proveedor no devuelve -> error de la liga, sin excepción
    fotmob_falso.ligas[("87", "2024/2025")] = fotmob_falso.ligas[("87", None)]
    res = jobs.backfill(_ctx(fotmob_falso, liga="laliga"), "2024-25")
    assert res["ligas"][0]["estado"] == "error"
    assert "2026-27" in res["ligas"][0]["detalle"]["error"]


def test_migrar_y_seed_dry_run(fotmob_falso):
    ctx = _ctx(fotmob_falso)
    assert jobs.migrar(ctx)["archivos"] == [
        "0001_schema.sql",
        "0002_rls.sql",
        "0003_views.sql",
        "0004_resolver_lineas.sql",
        "0005_btts_null.sql",
    ]
    assert jobs.seed(ctx)["aplicado"] is False
    assert jobs.resolver(ctx)["lineas_resueltas"] is None


# --------------------------------------------------------------------- CLI
def test_cli_parser():
    p = cli.construir_parser()
    a = p.parse_args(
        ["backfill", "--temporada", "2025/2026", "--liga", "laliga", "--limit", "5", "--dry-run"]
    )
    assert (a.comando, a.temporada, a.liga, a.limit, a.dry_run) == ("backfill", "2025-26", "laliga", 5, True)
    with pytest.raises(SystemExit):
        p.parse_args(["backfill", "--temporada", "2025"])
    with pytest.raises(SystemExit):
        p.parse_args([])


def test_cli_sin_db_url_falla_con_mensaje(monkeypatch, capsys):
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    assert cli.main(["diaria", "--log-format", "json"]) == 2
    assert "SUPABASE_DB_URL" in capsys.readouterr().err


def test_cli_diaria_dry_run(monkeypatch, capsys, fotmob_falso):
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    monkeypatch.setattr(cli, "crear_proveedor", lambda config: fotmob_falso.proveedor())
    codigo = cli.main(
        ["diaria", "--dry-run", "--liga", "laliga", "--ahora", "2026-12-19T05:30:00Z", "--log-format", "json"]
    )
    salida = capsys.readouterr()
    assert codigo == 0
    res = json.loads(salida.out)
    assert res["ligas"][0]["estado"] == "parcial"
    # logs estructurados: una línea JSON por evento en stderr
    eventos = [json.loads(linea) for linea in salida.err.strip().splitlines()]
    assert any(e["evento"] == "dry_run_partido" and e["partido"] == "fotmob:4800001" for e in eventos)
    assert all({"ts", "nivel", "evento"} <= set(e) for e in eventos)


def test_cli_codigo_1_si_una_liga_falla(monkeypatch, capsys, fotmob_falso):
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    monkeypatch.setattr(cli, "crear_proveedor", lambda config: fotmob_falso.proveedor())
    assert cli.main(["diaria", "--dry-run", "--liga", "premier-league", "--log-format", "texto"]) == 1
    capsys.readouterr()
