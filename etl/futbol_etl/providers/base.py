"""Interfaz ``DataProvider`` y modelo de datos neutral respecto al proveedor.

Nada en el esquema SQL ni en el frontend depende de un proveedor concreto: cada
implementación (FotMob hoy, un feed con licencia mañana) traduce su formato a estas
dataclasses. Los identificadores externos viajan siempre como ``fuente_id`` con el
prefijo del proveedor (``'fotmob:8650'``), tal y como fija docs/CONTRACTS.md §1.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

Posicion = Literal["POR", "DEF", "MED", "DEL"]
EstadoPartido = Literal["programado", "en_juego", "finalizado", "aplazado", "cancelado"]
TipoOnce = Literal["previsto", "oficial"]

ESTADOS_PARTIDO: tuple[str, ...] = ("programado", "en_juego", "finalizado", "aplazado", "cancelado")
POSICIONES: tuple[str, ...] = ("POR", "DEF", "MED", "DEL")


class ErrorProveedor(RuntimeError):
    """Fallo al obtener o interpretar datos de un proveedor."""


class NoEncontrado(ErrorProveedor):
    """El recurso no existe en el proveedor (HTTP 404 o equivalente)."""


class Prohibido(ErrorProveedor):
    """La fuente rechaza la petición (HTTP 401/403)."""


class DesafioAntiBot(ErrorProveedor):
    """La fuente devolvió una página de desafío (p. ej. Cloudflare Turnstile).

    Nunca se intenta resolver: se registra y se abandona ese elemento.
    """


# ---------------------------------------------------------------------------
# Entidades
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class EquipoRef:
    fuente_id: str
    nombre: str
    nombre_corto: str | None = None
    escudo_url: str | None = None


@dataclass(frozen=True)
class JugadorRef:
    fuente_id: str
    nombre: str
    posicion: Posicion | None = None
    dorsal: int | None = None
    foto_url: str | None = None


@dataclass(frozen=True)
class ArbitroRef:
    fuente_id: str
    nombre: str
    pais: str | None = None


# ---------------------------------------------------------------------------
# Calendario de liga
# ---------------------------------------------------------------------------
@dataclass
class PartidoCalendario:
    fuente_id: str
    temporada: str  # 'YYYY-YY'
    fecha_utc: datetime
    estado: EstadoPartido
    local: EquipoRef
    visitante: EquipoRef
    jornada: int | None = None
    goles_local: int | None = None
    goles_visitante: int | None = None

    @property
    def finalizado(self) -> bool:
        return self.estado == "finalizado"


@dataclass
class CalendarioLiga:
    liga_fuente_id: str
    temporada: str  # 'YYYY-YY'
    partidos: list[PartidoCalendario]
    temporadas_disponibles: list[str] = field(default_factory=list)
    nombre_liga: str | None = None


# ---------------------------------------------------------------------------
# Detalle de partido
# ---------------------------------------------------------------------------
@dataclass
class StatsEquipoPeriodo:
    """Totales de un equipo en un periodo (partido completo, 1ª o 2ª parte).

    Todos los campos son opcionales: ``None`` = la fuente no lo aporta.
    """

    posesion: float | None = None
    xg: float | None = None
    remates: int | None = None
    remates_puerta: int | None = None
    corners: int | None = None
    faltas: int | None = None
    amarillas: int | None = None
    rojas: int | None = None

    def vacio(self) -> bool:
        return all(getattr(self, f) is None for f in self.__dataclass_fields__)


@dataclass
class StatsEquipoPartido:
    total: StatsEquipoPeriodo
    primera_parte: StatsEquipoPeriodo | None = None
    segunda_parte: StatsEquipoPeriodo | None = None


@dataclass
class StatsJugadorPartido:
    jugador: JugadorRef
    equipo_fuente_id: str
    es_local: bool
    es_titular: bool | None  # None = la fuente no lo indica
    minutos: int | None
    posicion: Posicion | None = None
    remates: int | None = None
    remates_puerta: int | None = None
    faltas_cometidas: int | None = None
    faltas_recibidas: int | None = None
    entradas: int | None = None
    amarillas: int | None = None
    rojas: int | None = None
    goles: int | None = None
    asistencias: int | None = None
    xg: float | None = None
    xgot: float | None = None


@dataclass
class JugadorOnce:
    jugador: JugadorRef
    es_titular: bool
    posicion: Posicion | None = None


@dataclass
class OnceEquipo:
    equipo_fuente_id: str
    tipo: TipoOnce
    jugadores: list[JugadorOnce]
    formacion: str | None = None

    @property
    def titulares(self) -> list[JugadorOnce]:
        return [j for j in self.jugadores if j.es_titular]


@dataclass
class DetallePartido:
    fuente_id: str
    liga_fuente_id: str | None
    temporada: str  # 'YYYY-YY'
    fecha_utc: datetime
    estado: EstadoPartido
    local: EquipoRef
    visitante: EquipoRef
    jornada: int | None = None
    goles_local: int | None = None
    goles_visitante: int | None = None
    goles_local_1p: int | None = None
    goles_visitante_1p: int | None = None
    penaltis_local: int | None = None
    penaltis_visitante: int | None = None
    arbitro: ArbitroRef | None = None
    stats_local: StatsEquipoPartido | None = None
    stats_visitante: StatsEquipoPartido | None = None
    jugadores: list[StatsJugadorPartido] = field(default_factory=list)
    onces: list[OnceEquipo] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)

    @property
    def finalizado(self) -> bool:
        return self.estado == "finalizado"

    @property
    def tiene_stats_equipo(self) -> bool:
        return (
            self.stats_local is not None
            and self.stats_visitante is not None
            and not self.stats_local.total.vacio()
            and not self.stats_visitante.total.vacio()
        )

    @property
    def tiene_stats_jugadores(self) -> bool:
        return any((j.minutos or 0) > 0 for j in self.jugadores)

    @property
    def stats_completas(self) -> bool:
        """``true`` sólo si el partido terminó (con marcador) y hay stats de equipo Y de jugadores."""
        return (
            self.finalizado
            and self.goles_local is not None
            and self.goles_visitante is not None
            and self.tiene_stats_equipo
            and self.tiene_stats_jugadores
        )

    @property
    def tipo_once(self) -> Literal["ninguno", "previsto", "oficial"]:
        tipos = {o.tipo for o in self.onces if o.jugadores}
        if "oficial" in tipos:
            return "oficial"
        if "previsto" in tipos:
            return "previsto"
        return "ninguno"


# ---------------------------------------------------------------------------
# Interfaz
# ---------------------------------------------------------------------------
class DataProvider(ABC):
    """Contrato que debe cumplir cualquier fuente de datos.

    Las implementaciones deben ser *educadas* con la fuente (límite de frecuencia,
    reintentos con espera, User-Agent identificable) y respetar sus condiciones de uso.
    """

    #: prefijo de ``fuente_id`` (``'fotmob'`` → ``'fotmob:47'``)
    nombre: str = ""

    def id_externo(self, fuente_id: str) -> str:
        """``'fotmob:47'`` → ``'47'``. Rechaza ids de otro proveedor."""
        prefijo = f"{self.nombre}:"
        if not fuente_id.startswith(prefijo):
            raise ErrorProveedor(f"fuente_id {fuente_id!r} no pertenece al proveedor {self.nombre!r}")
        return fuente_id[len(prefijo) :]

    def fuente_id(self, id_externo: object) -> str:
        return f"{self.nombre}:{id_externo}"

    @abstractmethod
    def calendario_liga(self, liga_fuente_id: str, temporada: str | None = None) -> CalendarioLiga:
        """Calendario completo (jugados y por jugar) de una liga.

        ``temporada`` en formato ``'YYYY-YY'``; ``None`` = temporada actual según la fuente.
        """

    @abstractmethod
    def detalle_partido(self, partido_fuente_id: str) -> DetallePartido:
        """Detalle de un partido: marcador, árbitro, stats de equipo/jugador y onces."""

    def cerrar(self) -> None:  # opcional: por defecto no hay recursos
        """Libera recursos (conexiones HTTP…)."""
        return None

    def __enter__(self) -> DataProvider:
        return self

    def __exit__(self, *exc) -> None:
        self.cerrar()
