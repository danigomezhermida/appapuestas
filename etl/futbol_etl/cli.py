"""CLI: ``python -m futbol_etl <comando> [opciones]``.

Comandos: ``diaria``, ``onces``, ``backfill``, ``seed``, ``migrar``, ``resolver``.
Opciones comunes: ``--dry-run`` (descarga y parsea, no escribe ni se conecta a la BD),
``--liga <slug>``, ``--limit N`` (máx. partidos con detalle por liga).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from futbol_etl import jobs
from futbol_etl.config import ARCHIVO_SEED, DIR_MIGRACIONES, Config, ErrorConfiguracion
from futbol_etl.db import BaseDatos
from futbol_etl.logs import configurar_logging, get_logger
from futbol_etl.providers import crear_proveedor
from futbol_etl.utils import normalizar_temporada, parsear_fecha_utc

log = get_logger("futbol_etl")

COMANDOS_SIN_PROVEEDOR = {"seed", "migrar", "resolver"}


def _temporada(valor: str) -> str:
    try:
        return normalizar_temporada(valor)
    except ValueError as e:
        raise argparse.ArgumentTypeError(str(e)) from e


def _fecha(valor: str):
    f = parsear_fecha_utc(valor)
    if f is None:
        raise argparse.ArgumentTypeError(f"fecha ISO-8601 no válida: {valor!r}")
    return f


def construir_parser() -> argparse.ArgumentParser:
    comun = argparse.ArgumentParser(add_help=False)
    comun.add_argument("--dry-run", action="store_true", help="descarga y parsea, pero no escribe en la BD")
    comun.add_argument("--liga", metavar="SLUG", help="limita a una liga (slug de la tabla ligas)")
    comun.add_argument("--limit", type=int, metavar="N", help="máximo de partidos con detalle por liga")
    comun.add_argument("--log-level", default=None, help="DEBUG, INFO (defecto), WARNING…")
    comun.add_argument("--log-format", choices=("json", "texto"), default=None)
    comun.add_argument("--ahora", type=_fecha, help=argparse.SUPPRESS)  # depuración/tests

    p = argparse.ArgumentParser(
        prog="python -m futbol_etl",
        description="ETL de Futbol Valor: carga estadísticas en Supabase (PostgreSQL).",
    )
    sub = p.add_subparsers(dest="comando", required=True)
    sub.add_parser("diaria", parents=[comun], help="carga diaria (PLAN §4.2.1)")
    po = sub.add_parser("onces", parents=[comun], help="onces de partidos que empiezan pronto (§4.2.2)")
    po.add_argument("--minutos", type=int, default=None, help="ventana hacia delante (defecto 60)")
    pb = sub.add_parser("backfill", parents=[comun], help="carga una temporada completa (reanudable)")
    pb.add_argument("--temporada", type=_temporada, required=True, help="p. ej. 2025-26")
    pb.add_argument("--forzar", action="store_true", help="recarga también partidos ya completos")
    ps = sub.add_parser("seed", parents=[comun], help="aplica supabase/seed.sql")
    ps.add_argument("--archivo", type=Path, default=ARCHIVO_SEED)
    pm = sub.add_parser("migrar", parents=[comun], help="aplica supabase/migrations/*.sql en orden")
    pm.add_argument("--directorio", type=Path, default=DIR_MIGRACIONES)
    sub.add_parser("resolver", parents=[comun], help="ejecuta resolver_lineas_pendientes()")
    return p


def main(argv: list[str] | None = None) -> int:
    args = construir_parser().parse_args(argv)
    configurar_logging(args.log_level, args.log_format)
    try:
        config = Config.desde_entorno()
    except ErrorConfiguracion as e:
        log.error("configuracion_invalida", error=str(e))
        return 2
    opciones = jobs.Opciones(dry_run=args.dry_run, liga=args.liga, limite=args.limit, ahora=args.ahora)

    db: BaseDatos | None = None
    proveedor = None
    try:
        if not args.dry_run:
            db = BaseDatos.desde_url(config.exigir_db())
        if args.comando not in COMANDOS_SIN_PROVEEDOR:
            proveedor = crear_proveedor(config)
        ctx = jobs.Contexto(config=config, proveedor=proveedor, db=db, opciones=opciones)  # type: ignore[arg-type]
        log.info("inicio", comando=args.comando, dry_run=args.dry_run, liga=args.liga, limite=args.limit)
        if args.comando == "diaria":
            res = jobs.diaria(ctx)
        elif args.comando == "onces":
            res = jobs.onces(ctx, args.minutos)
        elif args.comando == "backfill":
            res = jobs.backfill(ctx, args.temporada, forzar=args.forzar)
        elif args.comando == "seed":
            res = jobs.seed(ctx, args.archivo)
        elif args.comando == "migrar":
            res = jobs.migrar(ctx, args.directorio)
        else:
            res = jobs.resolver(ctx)
    except ErrorConfiguracion as e:
        log.error("configuracion_invalida", error=str(e))
        return 2
    except Exception:
        log.exception("fallo_general", comando=args.comando)
        return 1
    finally:
        if proveedor is not None:
            proveedor.cerrar()
        if db is not None:
            db.cerrar()

    print(json.dumps(res, ensure_ascii=False, default=str, indent=2))
    errores = [lg["liga"] for lg in res.get("ligas", []) if lg.get("estado") == "error"]
    if errores:
        log.error("ligas_con_error", ligas=errores)
        return 1
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
