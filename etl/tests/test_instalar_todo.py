"""supabase/instalar_todo.sql debe estar al día con las migraciones y el seed."""

from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]


def test_instalar_todo_al_dia() -> None:
    partes = [
        "-- Fútbol Valor · instalación completa para el SQL Editor de Supabase.\n",
        "-- Generado a partir de supabase/migrations/0001..0005 y supabase/seed.sql (no editar a mano).\n",
        "-- Re-ejecutable: se puede lanzar más de una vez sin duplicar nada.\n\n",
    ]
    ficheros = [*sorted((RAIZ / "supabase/migrations").glob("*.sql")), RAIZ / "supabase/seed.sql"]
    for f in ficheros:
        partes.append(f"\n-- ============ {f.relative_to(RAIZ).as_posix()} ============\n")
        partes.append(f.read_text(encoding="utf-8"))
    esperado = "".join(partes)
    actual = (RAIZ / "supabase/instalar_todo.sql").read_text(encoding="utf-8")
    assert actual == esperado, "Regenera con supabase/generar_instalar_todo.sh"
