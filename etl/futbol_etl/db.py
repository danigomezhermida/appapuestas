"""Escritura en Supabase/PostgreSQL con psycopg 3.

* Conexión: ``SUPABASE_DB_URL``. En GitHub Actions hay que usar la URL del
  **Session pooler** de Supabase (``aws-0-<región>.pooler.supabase.com:5432``): el host
  directo ``db.<ref>.supabase.co`` sólo resuelve por IPv6 y los runners de GitHub no
  tienen IPv6. Se desactivan las sentencias preparadas del lado servidor
  (``prepare_threshold=None``) para funcionar también detrás de poolers.
* Todas las escrituras son ``INSERT … ON CONFLICT DO UPDATE``: por ``fuente_id`` en
  entidades (devolviendo ``id``) y por PK compuesta en tablas de stats.
* Una transacción por partido: o se escribe todo el partido o nada.
"""

from __future__ import annotations

import contextlib
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from futbol_etl import transform
from futbol_etl.ligas import Liga
from futbol_etl.logs import get_logger
from futbol_etl.providers.base import ArbitroRef, CalendarioLiga, DetallePartido, EquipoRef, JugadorRef

log = get_logger(__name__)

TAM_LOTE = 500

COLS_STATS_EQUIPO = (
    "partido_id", "equipo_id", "rival_id", "es_local", "temporada", "liga_id", "fecha_utc",
    "goles", "goles_encajados", "goles_1p", "goles_encajados_1p", "goles_2p", "goles_encajados_2p",
    "xg", "xga", "remates", "remates_concedidos", "remates_puerta", "remates_puerta_concedidos",
    "corners", "corners_concedidos", "corners_1p", "corners_2p", "faltas_cometidas", "faltas_recibidas",
    "amarillas", "rojas", "amarillas_rival", "rojas_rival", "posesion",
)  # fmt: skip
CLAVE_STATS_EQUIPO = ("partido_id", "equipo_id")
# columnas que se sobrescriben siempre (identidad/desnormalizadas); el resto con coalesce
DESNORM_EQUIPO = ("rival_id", "es_local", "temporada", "liga_id", "fecha_utc")

COLS_STATS_JUGADOR = (
    "partido_id", "jugador_id", "equipo_id", "rival_id", "liga_id", "temporada", "fecha_utc",
    "es_local", "es_titular", "minutos", "posicion", "remates", "remates_puerta", "faltas_cometidas",
    "faltas_recibidas", "entradas", "amarillas", "rojas", "goles", "asistencias", "xg", "xgot",
)  # fmt: skip
CLAVE_STATS_JUGADOR = ("partido_id", "jugador_id")
DESNORM_JUGADOR = (
    "equipo_id",
    "rival_id",
    "liga_id",
    "temporada",
    "fecha_utc",
    "es_local",
    "es_titular",
    "minutos",
)


@dataclass
class EstadoPartidoBD:
    id: int
    estado: str
    stats_completas: bool
    fecha_utc: datetime
    tipo_once: str
    # True si ya se cargó su detalle como partido terminado (hay filas en
    # stats_equipo_partido); False si sólo lo conoce el calendario.
    detalle_cargado: bool = False


@dataclass
class ResultadoCarga:
    partido_id: int
    fuente_id: str
    estado: str
    stats_completas: bool
    filas_equipo: int
    filas_jugador: int
    filas_once: int
    tipo_once: str


def conectar(url: str) -> psycopg.Connection:
    return psycopg.connect(url, autocommit=True, prepare_threshold=None, application_name="futbol-etl")


def _lotes(seq: Sequence[Any], n: int = TAM_LOTE) -> Iterable[Sequence[Any]]:
    for i in range(0, len(seq), n):
        yield seq[i : i + n]


def _sql_upsert_stats(tabla: str, cols: Sequence[str], clave: Sequence[str], desnorm: Sequence[str]) -> str:
    sets = []
    for c in cols:
        if c in clave:
            continue
        if c in desnorm:
            sets.append(f"{c} = excluded.{c}")
        else:
            sets.append(f"{c} = coalesce(excluded.{c}, {tabla}.{c})")
    return (
        f"insert into {tabla} ({', '.join(cols)}) values ({', '.join(f'%({c})s' for c in cols)}) "
        f"on conflict ({', '.join(clave)}) do update set {', '.join(sets)}"
    )


SQL_STATS_EQUIPO = _sql_upsert_stats(
    "stats_equipo_partido", COLS_STATS_EQUIPO, CLAVE_STATS_EQUIPO, DESNORM_EQUIPO
)
SQL_STATS_JUGADOR = _sql_upsert_stats(
    "stats_jugador_partido", COLS_STATS_JUGADOR, CLAVE_STATS_JUGADOR, DESNORM_JUGADOR
)

SQL_PARTIDO_DETALLE = """
insert into partidos (fuente_id, liga_id, temporada, jornada, fecha_utc, estado, local_id, visitante_id,
                      goles_local, goles_visitante, goles_local_1p, goles_visitante_1p,
                      penaltis_local, penaltis_visitante, arbitro_id, tipo_once, stats_completas)
values (%(fuente_id)s, %(liga_id)s, %(temporada)s, %(jornada)s, %(fecha_utc)s, %(estado)s, %(local_id)s,
        %(visitante_id)s, %(goles_local)s, %(goles_visitante)s, %(goles_local_1p)s, %(goles_visitante_1p)s,
        %(penaltis_local)s, %(penaltis_visitante)s, %(arbitro_id)s, %(tipo_once)s, %(stats_completas)s)
on conflict (fuente_id) do update set
  liga_id = excluded.liga_id,
  -- la temporada la fija el calendario (temporada pedida a la liga); el detalle a veces solo
  -- la deduce de la fecha, así que no se sobrescribe la ya guardada
  temporada = partidos.temporada,
  jornada = coalesce(excluded.jornada, partidos.jornada),
  fecha_utc = excluded.fecha_utc,
  estado = excluded.estado,
  local_id = excluded.local_id,
  visitante_id = excluded.visitante_id,
  goles_local = coalesce(excluded.goles_local, partidos.goles_local),
  goles_visitante = coalesce(excluded.goles_visitante, partidos.goles_visitante),
  goles_local_1p = coalesce(excluded.goles_local_1p, partidos.goles_local_1p),
  goles_visitante_1p = coalesce(excluded.goles_visitante_1p, partidos.goles_visitante_1p),
  penaltis_local = coalesce(excluded.penaltis_local, partidos.penaltis_local),
  penaltis_visitante = coalesce(excluded.penaltis_visitante, partidos.penaltis_visitante),
  arbitro_id = coalesce(excluded.arbitro_id, partidos.arbitro_id),
  tipo_once = case
      when excluded.tipo_once = 'ninguno' then partidos.tipo_once
      when partidos.tipo_once = 'oficial' and excluded.tipo_once = 'previsto' then partidos.tipo_once
      else excluded.tipo_once end,
  -- monótono: un partido con stats completas no vuelve a 'incompleto' por una respuesta parcial
  stats_completas = excluded.stats_completas or partidos.stats_completas,
  actualizado_en = now()
returning id, temporada
"""

# Mantiene coherentes las columnas desnormalizadas de las tablas de stats cuando el
# calendario cambia temporada/liga/fecha de un partido ya cargado (p. ej. un aplazado).
SQL_SINCRONIZAR_DESNORM = """
update {tabla} s set temporada = p.temporada, liga_id = p.liga_id, fecha_utc = p.fecha_utc
from partidos p
where p.id = s.partido_id and p.id = any(%s)
  and (s.temporada, s.liga_id, s.fecha_utc) is distinct from (p.temporada, p.liga_id, p.fecha_utc)
"""

SQL_ONCE = """
insert into partido_onces (partido_id, equipo_id, jugador_id, es_titular, tipo, prob_titular, posicion)
values (%(partido_id)s, %(equipo_id)s, %(jugador_id)s, %(es_titular)s, %(tipo)s, %(prob_titular)s, %(posicion)s)
on conflict (partido_id, jugador_id) do update set
  equipo_id = excluded.equipo_id, es_titular = excluded.es_titular, tipo = excluded.tipo,
  prob_titular = excluded.prob_titular, posicion = coalesce(excluded.posicion, partido_onces.posicion),
  actualizado_en = now()
"""


class BaseDatos:
    def __init__(self, conn: psycopg.Connection, url: str | None = None):
        self.conn = conn
        self._url = url

    @classmethod
    def desde_url(cls, url: str) -> BaseDatos:
        return cls(conectar(url), url)

    def cerrar(self) -> None:
        self.conn.close()

    def asegurar_conexion(self) -> None:
        """Reconecta si el pooler cerró la conexión durante una ejecución larga."""
        try:
            if not self.conn.closed:
                self.conn.execute("select 1")
                return
        except psycopg.OperationalError:
            pass
        if not self._url:
            raise psycopg.OperationalError("conexión cerrada y sin URL para reconectar")
        log.warning("db_reconexion")
        with contextlib.suppress(Exception):
            self.conn.close()
        self.conn = conectar(self._url)

    # ------------------------------------------------------------- consultas
    def ligas(self, slug: str | None = None, solo_activas: bool = True) -> list[Liga]:
        sql = "select id, slug, nombre, fuente_id from ligas where true"
        params: list[Any] = []
        if solo_activas:
            sql += " and activa"
        if slug:
            sql += " and slug = %s"
            params.append(slug)
        sql += " order by orden, id"
        with self.conn.cursor() as cur:
            cur.execute(sql, params)
            return [Liga(slug=r[1], nombre=r[2], fuente_id=r[3], id=r[0]) for r in cur.fetchall()]

    def ultimo_sync(self, liga_id: int, tarea: str) -> tuple[datetime | None, dict[str, Any]]:
        """Fecha y detalle de la última ejecución correcta (``ok``/``parcial``) de una tarea."""
        with self.conn.cursor() as cur:
            cur.execute(
                "select ejecutado_en, detalle from sync_log where liga_id = %s and tarea = %s "
                "and estado in ('ok','parcial') order by ejecutado_en desc limit 1",
                (liga_id, tarea),
            )
            r = cur.fetchone()
        return (r[0], r[1] or {}) if r else (None, {})

    def estado_partidos(self, liga_id: int, temporada: str) -> dict[str, EstadoPartidoBD]:
        with self.conn.cursor() as cur:
            cur.execute(
                "select p.fuente_id, p.id, p.estado::text, p.stats_completas, p.fecha_utc, p.tipo_once::text, "
                "exists (select 1 from stats_equipo_partido s where s.partido_id = p.id) "
                "from partidos p where p.liga_id = %s and p.temporada = %s",
                (liga_id, temporada),
            )
            return {r[0]: EstadoPartidoBD(r[1], r[2], r[3], r[4], r[5], r[6]) for r in cur.fetchall()}

    def partidos_para_onces(
        self, desde: datetime, hasta: datetime, slug: str | None = None
    ) -> list[dict[str, Any]]:
        sql = (
            "select p.id, p.fuente_id, p.liga_id, l.slug, p.fecha_utc, p.tipo_once::text as tipo_once "
            "from partidos p join ligas l on l.id = p.liga_id "
            "where p.estado in ('programado','en_juego') "
            "and p.fecha_utc between %s and %s and p.tipo_once <> 'oficial'"
        )
        params: list[Any] = [desde, hasta]
        if slug:  # una liga pedida explícitamente se procesa aunque esté inactiva (como en la diaria)
            sql += " and l.slug = %s"
            params.append(slug)
        else:
            sql += " and l.activa"
        sql += " order by p.fecha_utc, p.id"
        with self.conn.cursor(row_factory=dict_row) as cur:
            cur.execute(sql, params)
            return list(cur.fetchall())

    # ---------------------------------------------------------- entidades
    def upsert_equipos(
        self, equipos: Iterable[EquipoRef], liga_id: int | None, actualizar_liga: bool
    ) -> dict[str, int]:
        filas = list({e.fuente_id: transform.fila_equipo(e, liga_id) for e in equipos}.values())
        if not filas:
            return {}
        liga_expr = (
            "coalesce(excluded.liga_id, equipos.liga_id)"
            if actualizar_liga
            else "coalesce(equipos.liga_id, excluded.liga_id)"
        )
        ids: dict[str, int] = {}
        with self.conn.cursor() as cur:
            for lote in _lotes(filas):
                valores = ", ".join(["(%s, %s, %s, %s, %s)"] * len(lote))
                params = [
                    v
                    for f in lote
                    for v in (f["fuente_id"], f["nombre"], f["nombre_corto"], f["escudo_url"], f["liga_id"])
                ]
                cur.execute(
                    f"insert into equipos (fuente_id, nombre, nombre_corto, escudo_url, liga_id) values {valores} "
                    "on conflict (fuente_id) do update set nombre = excluded.nombre, "
                    "nombre_corto = coalesce(excluded.nombre_corto, equipos.nombre_corto), "
                    "escudo_url = coalesce(excluded.escudo_url, equipos.escudo_url), "
                    f"liga_id = {liga_expr}, actualizado_en = now() "
                    "returning fuente_id, id",
                    params,
                )
                ids.update({r[0]: r[1] for r in cur.fetchall()})
        return ids

    def upsert_jugadores(
        self, jugadores: Iterable[tuple[JugadorRef, int | None]], actualizar_equipo: bool
    ) -> dict[str, int]:
        filas = list({j.fuente_id: transform.fila_jugador(j, eq) for j, eq in jugadores}.values())
        if not filas:
            return {}
        equipo_expr = (
            "coalesce(excluded.equipo_id, jugadores.equipo_id)"
            if actualizar_equipo
            else "coalesce(jugadores.equipo_id, excluded.equipo_id)"
        )
        ids: dict[str, int] = {}
        with self.conn.cursor() as cur:
            for lote in _lotes(filas):
                valores = ", ".join(["(%s, %s, %s, %s::posicion_t, %s, %s)"] * len(lote))
                params = [
                    v
                    for f in lote
                    for v in (
                        f["fuente_id"],
                        f["nombre"],
                        f["equipo_id"],
                        f["posicion"],
                        f["dorsal"],
                        f["foto_url"],
                    )
                ]
                cur.execute(
                    f"insert into jugadores (fuente_id, nombre, equipo_id, posicion, dorsal, foto_url) values {valores} "
                    "on conflict (fuente_id) do update set nombre = excluded.nombre, "
                    f"equipo_id = {equipo_expr}, "
                    "posicion = coalesce(excluded.posicion, jugadores.posicion), "
                    "dorsal = coalesce(excluded.dorsal, jugadores.dorsal), "
                    "foto_url = coalesce(excluded.foto_url, jugadores.foto_url), "
                    "actualizado_en = now() returning fuente_id, id",
                    params,
                )
                ids.update({r[0]: r[1] for r in cur.fetchall()})
        return ids

    def upsert_arbitro(self, arbitro: ArbitroRef) -> int:
        with self.conn.cursor() as cur:
            cur.execute(
                "insert into arbitros (fuente_id, nombre, pais) values (%s, %s, %s) "
                "on conflict (fuente_id) do update set nombre = excluded.nombre, "
                "pais = coalesce(excluded.pais, arbitros.pais) returning id",
                (arbitro.fuente_id, arbitro.nombre, arbitro.pais),
            )
            return cur.fetchone()[0]

    # ----------------------------------------------------------- calendario
    def guardar_calendario(self, cal: CalendarioLiga, liga_id: int, actualizar_refs: bool) -> dict[str, int]:
        """UPSERT de equipos + partidos del calendario. No toca stats ni árbitro."""
        with self.conn.transaction():
            ids_equipos = self.upsert_equipos(transform.equipos_de_calendario(cal), liga_id, actualizar_refs)
            unicos = {p.fuente_id: p for p in cal.partidos}  # un id repetido rompería el UPSERT multi-fila
            filas = [transform.fila_partido_calendario(p, liga_id, ids_equipos) for p in unicos.values()]
            ids: dict[str, int] = {}
            with self.conn.cursor() as cur:
                for lote in _lotes(filas):
                    valores = ", ".join(
                        ["(%s, %s, %s, %s, %s, %s::estado_partido_t, %s, %s, %s, %s)"] * len(lote)
                    )
                    params = [
                        v
                        for f in lote
                        for v in (
                            f["fuente_id"], f["liga_id"], f["temporada"], f["jornada"], f["fecha_utc"],
                            f["estado"], f["local_id"], f["visitante_id"], f["goles_local"], f["goles_visitante"],
                        )
                    ]  # fmt: skip
                    cur.execute(
                        "insert into partidos (fuente_id, liga_id, temporada, jornada, fecha_utc, estado, "
                        f"local_id, visitante_id, goles_local, goles_visitante) values {valores} "
                        "on conflict (fuente_id) do update set liga_id = excluded.liga_id, "
                        "temporada = excluded.temporada, jornada = coalesce(excluded.jornada, partidos.jornada), "
                        "fecha_utc = excluded.fecha_utc, estado = excluded.estado, local_id = excluded.local_id, "
                        "visitante_id = excluded.visitante_id, "
                        "goles_local = coalesce(excluded.goles_local, partidos.goles_local), "
                        "goles_visitante = coalesce(excluded.goles_visitante, partidos.goles_visitante), "
                        "actualizado_en = now() returning fuente_id, id",
                        params,
                    )
                    ids.update({r[0]: r[1] for r in cur.fetchall()})
                if ids:
                    for tabla in ("stats_equipo_partido", "stats_jugador_partido"):
                        cur.execute(SQL_SINCRONIZAR_DESNORM.format(tabla=tabla), (list(ids.values()),))
        return ids

    # -------------------------------------------------------------- detalle
    def guardar_detalle(self, d: DetallePartido, liga_id: int, actualizar_refs: bool) -> ResultadoCarga:
        """Escribe un partido completo en UNA transacción."""
        with self.conn.transaction():
            ids_equipos = self.upsert_equipos([d.local, d.visitante], liga_id, actualizar_refs)
            local_id, visit_id = ids_equipos[d.local.fuente_id], ids_equipos[d.visitante.fuente_id]
            arbitro_id = self.upsert_arbitro(d.arbitro) if d.arbitro else None
            fila = transform.fila_partido_detalle(d, liga_id, local_id, visit_id, arbitro_id)
            with self.conn.cursor() as cur:
                cur.execute(SQL_PARTIDO_DETALLE, fila)
                partido_id, temporada = cur.fetchone()

            refs = transform.jugadores_de_detalle(d)
            ids_jugadores = self.upsert_jugadores(
                [(ref, ids_equipos.get(eq)) for ref, eq in refs.values()], actualizar_refs
            )
            ctx = transform.ContextoPartido(partido_id, liga_id, local_id, visit_id, temporada, d.fecha_utc)
            filas_eq = transform.filas_stats_equipo(d, ctx)
            filas_ju = transform.filas_stats_jugador(d, ctx, ids_jugadores)
            filas_on = transform.filas_onces(d, partido_id, ids_equipos, ids_jugadores)
            with self.conn.cursor() as cur:
                if filas_eq:
                    cur.executemany(SQL_STATS_EQUIPO, filas_eq)
                for lote in _lotes(filas_ju):
                    cur.executemany(SQL_STATS_JUGADOR, list(lote))
                if d.stats_completas:
                    # Respuesta completa: se borran las filas de jugadores que la fuente
                    # conoce (alineación o playerStats) pero ahora da como no jugados (p. ej.
                    # minutos corregidos a 0). Un jugador ausente de la respuesta no se toca,
                    # y con una respuesta parcial nunca se borra nada.
                    jugaron = {f["jugador_id"] for f in filas_ju}
                    obsoletos = sorted({ids_jugadores[f] for f in refs if f in ids_jugadores} - jugaron)
                    if obsoletos:
                        cur.execute(
                            "delete from stats_jugador_partido where partido_id = %s and jugador_id = any(%s)",
                            (partido_id, obsoletos),
                        )
            n_onces = self._reemplazar_onces(partido_id, filas_on)
            with self.conn.cursor() as cur:
                cur.execute(
                    "select tipo_once::text, stats_completas from partidos where id = %s", (partido_id,)
                )
                tipo_once, completas = cur.fetchone()
        return ResultadoCarga(
            partido_id=partido_id,
            fuente_id=d.fuente_id,
            estado=d.estado,
            stats_completas=completas,
            filas_equipo=len(filas_eq),
            filas_jugador=len(filas_ju),
            filas_once=n_onces,
            tipo_once=tipo_once,
        )

    def _reemplazar_onces(self, partido_id: int, filas: list[dict[str, Any]]) -> int:
        """Sustituye el once de cada equipo presente en ``filas``.

        Un once previsto nunca sobrescribe uno oficial ya guardado.
        """
        if not filas:
            return 0
        por_equipo: dict[int, list[dict[str, Any]]] = {}
        for f in filas:
            por_equipo.setdefault(f["equipo_id"], []).append(f)
        escritas = 0
        with self.conn.cursor() as cur:
            for equipo_id, fs in por_equipo.items():
                cur.execute(
                    "select bool_or(tipo = 'oficial') from partido_onces where partido_id = %s and equipo_id = %s",
                    (partido_id, equipo_id),
                )
                ya_oficial = bool(cur.fetchone()[0])
                if ya_oficial and all(f["tipo"] == "previsto" for f in fs):
                    continue
                cur.execute(
                    "delete from partido_onces where partido_id = %s and equipo_id = %s "
                    "and not (jugador_id = any(%s))",
                    (partido_id, equipo_id, [f["jugador_id"] for f in fs]),
                )
                cur.executemany(SQL_ONCE, fs)
                escritas += len(fs)
        return escritas

    # ----------------------------------------------------------- resolver/log
    def resolver_lineas(self) -> int:
        with self.conn.cursor() as cur:
            cur.execute("select resolver_lineas_pendientes()")
            return int(cur.fetchone()[0] or 0)

    def registrar_sync(
        self,
        liga_id: int | None,
        tarea: str,
        estado: str,
        partidos_nuevos: int,
        partidos_reintentados: int,
        detalle: dict[str, Any],
    ) -> int:
        with self.conn.cursor() as cur:
            cur.execute(
                "insert into sync_log (liga_id, tarea, estado, partidos_nuevos, partidos_reintentados, detalle) "
                "values (%s, %s, %s, %s, %s, %s) returning id",
                (liga_id, tarea, estado, partidos_nuevos, partidos_reintentados, Jsonb(detalle)),
            )
            return cur.fetchone()[0]

    def aplicar_sql(self, ruta: Path) -> None:
        """Ejecuta un fichero SQL completo (migración o seed) en una transacción."""
        texto = Path(ruta).read_text(encoding="utf-8")
        with self.conn.transaction(), self.conn.cursor() as cur:
            cur.execute(texto)  # sin parámetros: admite varias sentencias
        log.info("sql_aplicado", archivo=str(ruta))
