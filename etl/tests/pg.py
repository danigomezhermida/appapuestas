"""PostgreSQL para los tests de integración.

Orden de preferencia:
1. ``TEST_DATABASE_URL`` (p. ej. el *service container* de GitHub Actions). Se crea una
   base de datos temporal dentro de ese servidor y se borra al terminar.
2. Un clúster efímero con ``initdb``/``pg_ctl`` si están instalados (PATH o
   ``/usr/lib/postgresql/*/bin``). Si se ejecuta como root, el clúster corre como el
   usuario ``postgres`` del sistema.
3. Si no hay nada de lo anterior → los tests de integración se omiten (``pytest.skip``).
"""

from __future__ import annotations

import glob
import os
import pwd
import shutil
import socket
import subprocess
import tempfile
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from pathlib import Path

import psycopg
from psycopg.conninfo import conninfo_to_dict, make_conninfo

SUPABASE_STUB = """
do $$ begin
  create role anon nologin noinherit;
exception when duplicate_object then null; end $$;
do $$ begin
  create role authenticated nologin noinherit;
exception when duplicate_object then null; end $$;
do $$ begin
  create role service_role nologin noinherit bypassrls;
exception when duplicate_object then null; end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(
    coalesce(current_setting('request.jwt.claim.sub', true),
             (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')),
    '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Privilegios por defecto equivalentes a los de un proyecto Supabase: todo lo que se
-- crea en public es accesible para anon/authenticated/service_role salvo que RLS o un
-- REVOKE explícito (0002_rls.sql) lo impidan.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
"""


def _buscar_binario(nombre: str) -> str | None:
    encontrado = shutil.which(nombre)
    if encontrado:
        return encontrado
    candidatos = sorted(glob.glob(f"/usr/lib/postgresql/*/bin/{nombre}"), reverse=True)
    candidatos += sorted(glob.glob(f"/usr/local/opt/postgresql*/bin/{nombre}"), reverse=True)
    return candidatos[0] if candidatos else None


def _puerto_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class ClusterEfimero:
    def __init__(self) -> None:
        self.initdb = _buscar_binario("initdb")
        self.pg_ctl = _buscar_binario("pg_ctl")
        self.dir: Path | None = None
        self.puerto = _puerto_libre()
        self.como: list[str] = []

    def disponible(self) -> bool:
        if not (self.initdb and self.pg_ctl):
            return False
        if os.geteuid() == 0:
            try:
                pwd.getpwnam("postgres")
            except KeyError:
                return False
            runuser = shutil.which("runuser")
            if not runuser:
                return False
            self.como = [runuser, "-u", "postgres", "--"]
        return True

    def _run(self, *args: str) -> None:
        subprocess.run([*self.como, *args], check=True, capture_output=True, timeout=120)

    def arrancar(self) -> str:
        self.dir = Path(tempfile.mkdtemp(prefix="futbol-etl-pg-"))
        if self.como:
            pw = pwd.getpwnam("postgres")
            os.chown(self.dir, pw.pw_uid, pw.pw_gid)
        datos = self.dir / "data"
        self._run(self.initdb, "-D", str(datos), "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C")
        opciones = f"-p {self.puerto} -k {self.dir} -c listen_addresses='' -c fsync=off"
        self._run(
            self.pg_ctl, "-D", str(datos), "-o", opciones, "-l", str(self.dir / "log.txt"), "-w", "start"
        )
        return make_conninfo(host=str(self.dir), port=self.puerto, user="postgres", dbname="postgres")

    def parar(self) -> None:
        if self.dir is None:
            return
        with suppress(subprocess.SubprocessError):
            self._run(self.pg_ctl, "-D", str(self.dir / "data"), "-m", "immediate", "stop")
        shutil.rmtree(self.dir, ignore_errors=True)


@contextmanager
def servidor_postgres() -> Iterator[str | None]:
    """Devuelve la conninfo de un servidor (base ``postgres``) o ``None`` si no hay."""
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        yield url
        return
    cluster = ClusterEfimero()
    if not cluster.disponible():
        yield None
        return
    try:
        conninfo = cluster.arrancar()
    except (subprocess.SubprocessError, OSError):
        cluster.parar()
        yield None
        return
    try:
        yield conninfo
    finally:
        cluster.parar()


@contextmanager
def base_datos_temporal(conninfo_servidor: str) -> Iterator[str]:
    """Crea una base de datos vacía y devuelve su conninfo; la borra al salir."""
    nombre = f"futbol_etl_test_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(conninfo_servidor, autocommit=True) as c:
        c.execute(f'create database "{nombre}"')
    params = conninfo_to_dict(conninfo_servidor)
    params["dbname"] = nombre
    try:
        yield make_conninfo(**params)
    finally:
        for _ in range(5):
            try:
                with psycopg.connect(conninfo_servidor, autocommit=True) as c:
                    c.execute(
                        "select pg_terminate_backend(pid) from pg_stat_activity "
                        "where datname = %s and pid <> pg_backend_pid()",
                        (nombre,),
                    )
                    c.execute(f'drop database if exists "{nombre}"')
                break
            except psycopg.Error:
                time.sleep(0.2)


def preparar_supabase(conninfo: str) -> None:
    """Roles anon/authenticated/service_role, esquema auth y gen_random_uuid()."""
    with psycopg.connect(conninfo, autocommit=True) as c:
        c.execute(SUPABASE_STUB)
        try:
            c.execute("select gen_random_uuid()")
        except psycopg.errors.UndefinedFunction:  # PostgreSQL < 13
            c.execute("create extension if not exists pgcrypto")
