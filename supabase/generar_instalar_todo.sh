#!/usr/bin/env bash
# Regenera supabase/instalar_todo.sql (migraciones en orden + seed) para pegarlo en el SQL Editor.
set -euo pipefail
cd "$(dirname "$0")/.."
{
  printf -- "-- Fútbol Valor · instalación completa para el SQL Editor de Supabase.\n"
  printf -- "-- Generado a partir de supabase/migrations/0001..0005 y supabase/seed.sql (no editar a mano).\n"
  printf -- "-- Re-ejecutable: se puede lanzar más de una vez sin duplicar nada.\n\n"
  for f in supabase/migrations/*.sql supabase/seed.sql; do
    printf -- "\n-- ============ %s ============\n" "$f"
    cat "$f"
  done
} > supabase/instalar_todo.sql
