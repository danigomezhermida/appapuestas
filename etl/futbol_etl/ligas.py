"""Catálogo de ligas por defecto (espejo de supabase/seed.sql).

Sólo se usa cuando no hay base de datos (``--dry-run`` sin ``SUPABASE_DB_URL``); en modo
normal la fuente de verdad es la tabla ``ligas`` (columna ``activa``). Un test comprueba
que esta lista coincide con el seed.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Liga:
    slug: str
    nombre: str
    fuente_id: str
    id: int | None = None  # id interno (sólo con BD)


LIGAS_POR_DEFECTO: tuple[Liga, ...] = (
    Liga("premier-league", "Premier League", "fotmob:47"),
    Liga("laliga", "LaLiga EA Sports", "fotmob:87"),
    Liga("serie-a", "Serie A", "fotmob:55"),
    Liga("bundesliga", "Bundesliga", "fotmob:54"),
    Liga("ligue-1", "Ligue 1", "fotmob:53"),
    Liga("championship", "EFL Championship", "fotmob:48"),
    Liga("laliga-hypermotion", "LaLiga Hypermotion", "fotmob:140"),
)
