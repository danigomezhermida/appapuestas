"""Proveedores de datos. Para añadir uno nuevo: implementa ``DataProvider`` (ver base.py)
y regístralo en ``PROVEEDORES``."""

from __future__ import annotations

from collections.abc import Callable

from futbol_etl.config import Config
from futbol_etl.providers.base import DataProvider


def _fotmob(config: Config) -> DataProvider:
    from futbol_etl.providers.fotmob import FotmobProvider

    return FotmobProvider.desde_config(config)


PROVEEDORES: dict[str, Callable[[Config], DataProvider]] = {
    "fotmob": _fotmob,
}


def crear_proveedor(config: Config) -> DataProvider:
    try:
        fabrica = PROVEEDORES[config.proveedor]
    except KeyError as e:
        raise ValueError(
            f"proveedor desconocido {config.proveedor!r}; disponibles: {', '.join(PROVEEDORES)}"
        ) from e
    return fabrica(config)
