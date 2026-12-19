"""futbol_etl · ETL de Futbol Valor (Fase 1).

Descarga calendario, estadísticas de partido/equipo/jugador, árbitros y onces desde un
``DataProvider`` (hoy FotMob) y los escribe en Supabase/PostgreSQL con UPSERT idempotente.
"""

__version__ = "0.1.0"
