"""Tareas del ETL (docs/PLAN.md §4.2).

* ``diaria``   — §4.2.1: calendario, finalizados nuevos, reintentos, próximos 5 días,
  resolución de líneas y una fila de ``sync_log`` por liga.
* ``onces``    — §4.2.2: onces oficiales para partidos que empiezan en ≤ 60 min.
* ``backfill`` — carga una temporada completa (p. ej. la anterior), reanudable.
* ``seed`` / ``migrar`` / ``resolver`` — utilidades.

Una liga que falla nunca detiene a las demás: el error se registra en su ``sync_log``.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from futbol_etl.config import ARCHIVO_SEED, DIR_MIGRACIONES, Config
from futbol_etl.db import BaseDatos, EstadoPartidoBD
from futbol_etl.ligas import LIGAS_POR_DEFECTO, Liga
from futbol_etl.logs import get_logger
from futbol_etl.providers.base import CalendarioLiga, DataProvider, DetallePartido, PartidoCalendario
from futbol_etl.utils import normalizar_temporada, temporada_por_fecha

log = get_logger(__name__)

# Margen al comparar con el último sync correcto (partidos que acabaron mientras corría).
MARGEN_SYNC = timedelta(hours=6)
# Ventana hacia atrás de la tarea de onces (partidos recién empezados).
MARGEN_ONCES = timedelta(minutes=15)


@dataclass
class Opciones:
    dry_run: bool = False
    liga: str | None = None  # slug
    limite: int | None = None  # máx. partidos (detalle) por liga
    ahora: datetime | None = None

    def instante(self) -> datetime:
        return self.ahora or datetime.now(UTC)


@dataclass
class ResultadoLiga:
    liga: str
    estado: str = "ok"  # ok | parcial | error
    nuevos: int = 0
    reintentados: int = 0
    detalle: dict[str, Any] = field(default_factory=dict)


@dataclass
class Contexto:
    config: Config
    proveedor: DataProvider
    db: BaseDatos | None
    opciones: Opciones

    @property
    def escribe(self) -> bool:
        return self.db is not None and not self.opciones.dry_run


# =============================================================================
# Utilidades comunes
# =============================================================================
def ligas_objetivo(ctx: Contexto) -> list[Liga]:
    if ctx.db is not None:
        ligas = ctx.db.ligas(slug=ctx.opciones.liga, solo_activas=ctx.opciones.liga is None)
    else:
        ligas = [lg for lg in LIGAS_POR_DEFECTO if ctx.opciones.liga in (None, lg.slug)]
    if ctx.opciones.liga and not ligas:
        raise ValueError(f"liga desconocida: {ctx.opciones.liga!r}")
    return ligas


def _resumen_detalle(d: DetallePartido) -> dict[str, Any]:
    return {
        "partido": d.fuente_id,
        "estado": d.estado,
        "marcador": f"{d.goles_local}-{d.goles_visitante}" if d.goles_local is not None else None,
        "stats_completas": d.stats_completas,
        "jugadores": len(d.jugadores),
        "tipo_once": d.tipo_once,
        "arbitro": d.arbitro.nombre if d.arbitro else None,
    }


def _cargar_partido(
    ctx: Contexto, liga: Liga, fuente_id: str, actualizar_refs: bool
) -> tuple[DetallePartido, bool, str]:
    """Descarga y (si procede) guarda un partido. Devuelve (detalle, stats_completas, tipo_once)."""
    d = ctx.proveedor.detalle_partido(fuente_id)
    if d.liga_fuente_id and d.liga_fuente_id != liga.fuente_id:
        log.warning("liga_distinta", partido=fuente_id, esperada=liga.fuente_id, recibida=d.liga_fuente_id)
    if not ctx.escribe:
        log.info("dry_run_partido", liga=liga.slug, **_resumen_detalle(d))
        return d, d.stats_completas, d.tipo_once
    assert ctx.db is not None and liga.id is not None
    # Una conexión caída (pooler, red) no debe hacer fallar todos los partidos restantes.
    ctx.db.asegurar_conexion()
    r = ctx.db.guardar_detalle(d, liga.id, actualizar_refs)
    log.info(
        "partido_guardado",
        liga=liga.slug,
        partido=fuente_id,
        partido_id=r.partido_id,
        estado=r.estado,
        stats_completas=r.stats_completas,
        filas_equipo=r.filas_equipo,
        filas_jugador=r.filas_jugador,
        filas_once=r.filas_once,
    )
    return d, r.stats_completas, r.tipo_once


def _estado_final(fallidos: list, intentados: int) -> str:
    if not fallidos:
        return "ok"
    return "error" if intentados and len(fallidos) >= intentados else "parcial"


def _asegurar_db(ctx: Contexto) -> None:
    if ctx.escribe:
        assert ctx.db is not None
        ctx.db.asegurar_conexion()


def _registrar(ctx: Contexto, liga: Liga, tarea: str, r: ResultadoLiga) -> None:
    log.info(
        "sync_liga",
        tarea=tarea,
        liga=liga.slug,
        estado=r.estado,
        nuevos=r.nuevos,
        reintentados=r.reintentados,
    )
    if not ctx.escribe or liga.id is None:
        return
    assert ctx.db is not None
    try:
        ctx.db.asegurar_conexion()
        ctx.db.registrar_sync(liga.id, tarea, r.estado, r.nuevos, r.reintentados, r.detalle)
    except Exception:
        log.exception("sync_log_fallo", liga=liga.slug, tarea=tarea)


def seleccionar_pendientes(
    cal: CalendarioLiga,
    previo: dict[str, EstadoPartidoBD],
    ultimo_ok: datetime | None,
    ahora: datetime,
    dias_reintento: int,
) -> tuple[list[PartidoCalendario], list[PartidoCalendario]]:
    """Clasifica los finalizados del calendario en (nuevos, reintentos).

    ``previo`` es el estado de la BD ANTES de guardar el calendario de esta ejecución.

    * nuevos: partidos terminados desde la última carga, es decir, que no estaban en la BD
      o que la BD aún tenía sin finalizar. También los que el calendario ya había dado por
      terminados pero cuyo detalle nunca llegó a cargarse (fallo de red, ejecución
      interrumpida…), si son posteriores al último ``sync_log`` correcto (con margen) o
      están dentro de la ventana de reintento.
    * reintentos: detalle ya cargado como terminado pero con ``stats_completas = false``,
      jugados en los últimos ``dias_reintento`` días. Un partido incompleto de la
      ejecución anterior es un reintento, no un "nuevo" (no se cuenta dos veces).

    Huecos más antiguos (p. ej. fallos en la primera carga) se rellenan con ``backfill``.
    """
    nuevos: list[PartidoCalendario] = []
    reintentos: list[PartidoCalendario] = []
    limite_reintento = ahora - timedelta(days=dias_reintento)
    for p in sorted(cal.partidos, key=lambda x: x.fecha_utc):
        if not p.finalizado:
            continue
        prev = previo.get(p.fuente_id)
        if prev is not None and prev.stats_completas:
            continue
        if prev is None or prev.estado != "finalizado":
            nuevos.append(p)
        elif not prev.detalle_cargado:
            if ultimo_ok is None or p.fecha_utc >= ultimo_ok - MARGEN_SYNC or p.fecha_utc >= limite_reintento:
                nuevos.append(p)
        elif p.fecha_utc >= limite_reintento:
            reintentos.append(p)
    return nuevos, reintentos


# =============================================================================
# Diaria
# =============================================================================
def _diaria_liga(ctx: Contexto, liga: Liga) -> ResultadoLiga:
    inicio = time.monotonic()
    ahora = ctx.opciones.instante()
    cfg = ctx.config
    r = ResultadoLiga(liga.slug)
    cal = ctx.proveedor.calendario_liga(liga.fuente_id)
    previo: dict[str, EstadoPartidoBD] = {}
    ultimo_ok: datetime | None = None
    if ctx.escribe:
        assert ctx.db is not None and liga.id is not None
        previo = ctx.db.estado_partidos(liga.id, cal.temporada)
        ultimo_ok, _ = ctx.db.ultimo_sync(liga.id, "diaria")
        ctx.db.guardar_calendario(cal, liga.id, actualizar_refs=True)

    nuevos, reintentos = seleccionar_pendientes(cal, previo, ultimo_ok, ahora, cfg.dias_reintento)
    fin_proximos = ahora + timedelta(days=cfg.dias_proximos)
    proximos = sorted(
        (
            p
            for p in cal.partidos
            if p.estado in ("programado", "en_juego") and ahora <= p.fecha_utc <= fin_proximos
        ),
        key=lambda x: x.fecha_utc,
    )
    # Terminados en orden cronológico (nuevos y reintentos mezclados) y después los
    # próximos: así el equipo "actual" de cada jugador (upsert de jugadores) lo fija
    # siempre el partido más reciente, no un reintento antiguo procesado al final.
    terminados = sorted(
        [(p, "nuevo") for p in nuevos] + [(p, "reintento") for p in reintentos],
        key=lambda x: x[0].fecha_utc,
    )
    trabajo = terminados + [(p, "proximo") for p in proximos]
    omitidos = 0
    if ctx.opciones.limite is not None and len(trabajo) > ctx.opciones.limite:
        omitidos = len(trabajo) - ctx.opciones.limite
        trabajo = trabajo[: ctx.opciones.limite]

    fallidos: list[dict[str, str]] = []
    incompletos: list[str] = []
    completados_reintento: list[str] = []
    n_proximos = n_onces = 0
    for p, tipo in trabajo:
        try:
            d, completas, tipo_once = _cargar_partido(ctx, liga, p.fuente_id, actualizar_refs=True)
        except Exception as e:
            log.exception("partido_fallo", liga=liga.slug, partido=p.fuente_id, tipo=tipo)
            fallidos.append({"partido": p.fuente_id, "tipo": tipo, "error": f"{type(e).__name__}: {e}"[:300]})
            continue
        if tipo == "proximo":
            n_proximos += 1
            n_onces += tipo_once != "ninguno"
            continue
        if d.finalizado and not completas:
            incompletos.append(p.fuente_id)
        if tipo == "nuevo":
            r.nuevos += 1
        else:
            r.reintentados += 1
            if completas:
                completados_reintento.append(p.fuente_id)

    r.estado = _estado_final(fallidos, len(trabajo))
    r.detalle = {
        "temporada": cal.temporada,
        "proveedor": ctx.proveedor.nombre,
        "calendario": len(cal.partidos),
        "pendientes_nuevos": len(nuevos),
        "pendientes_reintento": len(reintentos),
        "reintentos_completados": completados_reintento,
        "incompletos": incompletos,
        "proximos": n_proximos,
        "proximos_con_once": n_onces,
        "omitidos_por_limite": omitidos,
        "fallidos": fallidos,
        "duracion_s": round(time.monotonic() - inicio, 2),
    }
    return r


def diaria(ctx: Contexto) -> dict[str, Any]:
    resultados: list[ResultadoLiga] = []
    for liga in ligas_objetivo(ctx):
        try:
            _asegurar_db(ctx)
            r = _diaria_liga(ctx, liga)
        except Exception as e:
            log.exception("liga_fallo", liga=liga.slug, tarea="diaria")
            r = ResultadoLiga(liga.slug, estado="error", detalle={"error": f"{type(e).__name__}: {e}"[:500]})
        _registrar(ctx, liga, "diaria", r)
        resultados.append(r)
    resueltas = None
    if ctx.escribe:
        assert ctx.db is not None
        try:
            ctx.db.asegurar_conexion()
            resueltas = ctx.db.resolver_lineas()
            log.info("lineas_resueltas", n=resueltas)
        except Exception:
            log.exception("resolver_lineas_fallo")
    return {"tarea": "diaria", "ligas": [r.__dict__ for r in resultados], "lineas_resueltas": resueltas}


# =============================================================================
# Onces
# =============================================================================
def onces(ctx: Contexto, minutos: int | None = None) -> dict[str, Any]:
    ahora = ctx.opciones.instante()
    minutos = minutos if minutos is not None else ctx.config.minutos_onces
    desde, hasta = ahora - MARGEN_ONCES, ahora + timedelta(minutes=minutos)
    ligas = {lg.slug: lg for lg in ligas_objetivo(ctx)}
    candidatos: list[tuple[Liga, str]] = []
    if ctx.db is not None:
        for fila in ctx.db.partidos_para_onces(desde, hasta, ctx.opciones.liga):
            if fila["slug"] in ligas:
                candidatos.append((ligas[fila["slug"]], fila["fuente_id"]))
    else:  # dry-run sin BD: se consultan los calendarios
        for liga in ligas.values():
            try:
                cal = ctx.proveedor.calendario_liga(liga.fuente_id)
            except Exception:
                log.exception("liga_fallo", liga=liga.slug, tarea="onces")
                continue
            candidatos += [
                (liga, p.fuente_id)
                for p in cal.partidos
                if p.estado in ("programado", "en_juego") and desde <= p.fecha_utc <= hasta
            ]
    if ctx.opciones.limite is not None:
        candidatos = candidatos[: ctx.opciones.limite]
    log.info("onces_candidatos", n=len(candidatos), desde=desde.isoformat(), hasta=hasta.isoformat())

    por_liga: dict[str, ResultadoLiga] = {}
    for liga, fuente_id in candidatos:
        r = por_liga.setdefault(
            liga.slug,
            ResultadoLiga(
                liga.slug, detalle={"oficiales": [], "previstos": [], "sin_once": [], "fallidos": []}
            ),
        )
        try:
            _, _, tipo = _cargar_partido(ctx, liga, fuente_id, actualizar_refs=True)
        except Exception as e:
            log.exception("partido_fallo", liga=liga.slug, partido=fuente_id, tarea="onces")
            r.detalle["fallidos"].append({"partido": fuente_id, "error": f"{type(e).__name__}: {e}"[:300]})
            continue
        clave = {"oficial": "oficiales", "previsto": "previstos"}.get(tipo, "sin_once")
        r.detalle[clave].append(fuente_id)
        r.nuevos += 1
    for slug, r in por_liga.items():
        intentados = r.nuevos + len(r.detalle["fallidos"])
        r.estado = _estado_final(r.detalle["fallidos"], intentados)
        r.detalle["ventana_min"] = minutos
        _registrar(ctx, ligas[slug], "onces", r)
    return {"tarea": "onces", "candidatos": len(candidatos), "ligas": [r.__dict__ for r in por_liga.values()]}


# =============================================================================
# Backfill
# =============================================================================
def backfill(ctx: Contexto, temporada: str, forzar: bool = False) -> dict[str, Any]:
    temporada = normalizar_temporada(temporada)
    ahora = ctx.opciones.instante()
    # Sólo la temporada actual (o futura) puede actualizar el equipo/liga "actual" de
    # equipos y jugadores; una temporada pasada no debe deshacer ascensos/fichajes.
    actualizar_refs = temporada >= temporada_por_fecha(ahora)
    resultados: list[ResultadoLiga] = []
    for liga in ligas_objetivo(ctx):
        inicio = time.monotonic()
        r = ResultadoLiga(liga.slug)
        try:
            _asegurar_db(ctx)
            cal = ctx.proveedor.calendario_liga(liga.fuente_id, temporada)
            if cal.temporada != temporada:
                raise ValueError(f"el proveedor devolvió la temporada {cal.temporada}, se pidió {temporada}")
            previo: dict[str, EstadoPartidoBD] = {}
            if ctx.escribe:
                assert ctx.db is not None and liga.id is not None
                previo = ctx.db.estado_partidos(liga.id, temporada)
                ctx.db.guardar_calendario(cal, liga.id, actualizar_refs=actualizar_refs)
            pendientes = [
                p
                for p in sorted(cal.partidos, key=lambda x: x.fecha_utc)
                if p.finalizado
                and (forzar or p.fuente_id not in previo or not previo[p.fuente_id].stats_completas)
            ]
            total_pendientes = len(pendientes)
            if ctx.opciones.limite is not None:
                pendientes = pendientes[: ctx.opciones.limite]
            fallidos: list[dict[str, str]] = []
            incompletos: list[str] = []
            for p in pendientes:
                try:
                    _, completas, _ = _cargar_partido(ctx, liga, p.fuente_id, actualizar_refs)
                except Exception as e:
                    log.exception("partido_fallo", liga=liga.slug, partido=p.fuente_id, tarea="backfill")
                    fallidos.append({"partido": p.fuente_id, "error": f"{type(e).__name__}: {e}"[:300]})
                    continue
                r.nuevos += 1
                if not completas:
                    incompletos.append(p.fuente_id)
            r.estado = _estado_final(fallidos, len(pendientes))
            r.detalle = {
                "temporada": temporada,
                "calendario": len(cal.partidos),
                "finalizados": sum(p.finalizado for p in cal.partidos),
                "ya_completos": sum(1 for v in previo.values() if v.stats_completas) if not forzar else 0,
                "pendientes": total_pendientes,
                "cargados": r.nuevos,
                "restantes": total_pendientes - r.nuevos,
                "incompletos": incompletos,
                "fallidos": fallidos,
                "duracion_s": round(time.monotonic() - inicio, 2),
            }
        except Exception as e:
            log.exception("liga_fallo", liga=liga.slug, tarea="backfill")
            r.estado = "error"
            r.detalle = {"temporada": temporada, "error": f"{type(e).__name__}: {e}"[:500]}
        _registrar(ctx, liga, "backfill", r)
        resultados.append(r)
    return {"tarea": "backfill", "temporada": temporada, "ligas": [r.__dict__ for r in resultados]}


# =============================================================================
# SQL
# =============================================================================
def migraciones(directorio: Path = DIR_MIGRACIONES) -> list[Path]:
    return sorted(Path(directorio).glob("[0-9][0-9][0-9][0-9]_*.sql"))


def migrar(ctx: Contexto, directorio: Path = DIR_MIGRACIONES) -> dict[str, Any]:
    archivos = migraciones(directorio)
    if not archivos:
        raise FileNotFoundError(f"no hay migraciones en {directorio}")
    for a in archivos:
        if ctx.escribe:
            assert ctx.db is not None
            ctx.db.aplicar_sql(a)
        else:
            log.info("dry_run_sql", archivo=str(a), bytes=a.stat().st_size)
    return {"tarea": "migrar", "archivos": [a.name for a in archivos]}


def seed(ctx: Contexto, archivo: Path = ARCHIVO_SEED) -> dict[str, Any]:
    archivo = Path(archivo)
    if not archivo.exists():
        raise FileNotFoundError(archivo)
    if ctx.escribe:
        assert ctx.db is not None
        ctx.db.aplicar_sql(archivo)
    else:
        log.info("dry_run_sql", archivo=str(archivo), bytes=archivo.stat().st_size)
    return {"tarea": "seed", "archivo": str(archivo), "aplicado": ctx.escribe}


def resolver(ctx: Contexto) -> dict[str, Any]:
    if not ctx.escribe:
        return {"tarea": "resolver", "lineas_resueltas": None}
    assert ctx.db is not None
    return {"tarea": "resolver", "lineas_resueltas": ctx.db.resolver_lineas()}
