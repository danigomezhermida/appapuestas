-- Fútbol Valor · instalación completa para el SQL Editor de Supabase.
-- Generado a partir de supabase/migrations/0001..0005 y supabase/seed.sql (no editar a mano).
-- Re-ejecutable: se puede lanzar más de una vez sin duplicar nada.


-- ============ supabase/migrations/0001_schema.sql ============
-- =============================================================================
-- 0001 · Esquema base (autoritativo). Ver docs/CONTRACTS.md
-- Todas las escrituras del ETL usan UPSERT por `fuente_id` (entidades) o por
-- la PK compuesta (tablas de stats) => idempotencia total, cero duplicados.
-- =============================================================================

-- ---------- Tipos ------------------------------------------------------------
do $$ begin
  create type posicion_t      as enum ('POR','DEF','MED','DEL');
  create type estado_partido_t as enum ('programado','en_juego','finalizado','aplazado','cancelado');
  create type tipo_once_t     as enum ('ninguno','previsto','oficial');
  create type tipo_comp_t     as enum ('liga','copa','europa','seleccion');
  create type sync_estado_t   as enum ('ok','parcial','error');
exception when duplicate_object then null; end $$;

-- ---------- Catálogo ---------------------------------------------------------
create table if not exists ligas (
  id          bigint generated always as identity primary key,
  slug        text not null unique,             -- 'premier-league'
  nombre      text not null,
  pais        text not null,
  nivel       smallint not null check (nivel between 1 and 5),
  tipo        tipo_comp_t not null default 'liga',  -- principio anti-sesgo nº1
  fuente_id   text not null unique,             -- 'fotmob:47'
  activa      boolean not null default true,
  orden       smallint not null default 100
);

create table if not exists equipos (
  id            bigint generated always as identity primary key,
  fuente_id     text not null unique,           -- 'fotmob:8650'
  nombre        text not null,
  nombre_corto  text,
  escudo_url    text,
  liga_id       bigint references ligas(id) on delete set null,
  actualizado_en timestamptz not null default now()
);

create table if not exists jugadores (
  id          bigint generated always as identity primary key,
  fuente_id   text not null unique,             -- 'fotmob:961995'
  nombre      text not null,
  equipo_id   bigint references equipos(id) on delete set null,
  posicion    posicion_t,
  dorsal      smallint,
  foto_url    text,
  activo      boolean not null default true,
  actualizado_en timestamptz not null default now()
);

create table if not exists arbitros (
  id          bigint generated always as identity primary key,
  fuente_id   text not null unique,             -- 'fotmob:ref:jose-maria-sanchez-martinez'
  nombre      text not null,
  pais        text
);

-- ---------- Partidos ---------------------------------------------------------
create table if not exists partidos (
  id                  bigint generated always as identity primary key,
  fuente_id           text not null unique,     -- 'fotmob:4506263'
  liga_id             bigint not null references ligas(id),
  temporada           text not null check (temporada ~ '^\d{4}-\d{2}$'),  -- '2026-27'
  jornada             smallint,
  fecha_utc           timestamptz not null,
  estado              estado_partido_t not null default 'programado',
  local_id            bigint not null references equipos(id),
  visitante_id        bigint not null references equipos(id),
  goles_local         smallint,
  goles_visitante     smallint,
  goles_local_1p      smallint,
  goles_visitante_1p  smallint,
  penaltis_local      smallint,                 -- penaltis señalados (para perfil árbitro)
  penaltis_visitante  smallint,
  arbitro_id          bigint references arbitros(id) on delete set null,
  tipo_once           tipo_once_t not null default 'ninguno',
  stats_completas     boolean not null default false,
  actualizado_en      timestamptz not null default now(),
  check (local_id <> visitante_id)
);
create index if not exists partidos_fecha_idx        on partidos (fecha_utc);
create index if not exists partidos_liga_temp_idx    on partidos (liga_id, temporada, fecha_utc);
create index if not exists partidos_local_idx        on partidos (local_id, fecha_utc);
create index if not exists partidos_visitante_idx    on partidos (visitante_id, fecha_utc);
create index if not exists partidos_arbitro_idx      on partidos (arbitro_id);
create index if not exists partidos_pendientes_idx   on partidos (estado, stats_completas);

-- Onces previstos u oficiales de partidos próximos
create table if not exists partido_onces (
  partido_id    bigint not null references partidos(id) on delete cascade,
  equipo_id     bigint not null references equipos(id),
  jugador_id    bigint not null references jugadores(id),
  es_titular    boolean not null,
  tipo          tipo_once_t not null check (tipo in ('previsto','oficial')),
  prob_titular  numeric(4,3) check (prob_titular between 0 and 1),
  posicion      posicion_t,
  actualizado_en timestamptz not null default now(),
  primary key (partido_id, jugador_id)
);
create index if not exists partido_onces_jugador_idx on partido_onces (jugador_id);

-- ---------- Stats por equipo y partido (una fila por equipo) ------------------
create table if not exists stats_equipo_partido (
  partido_id                 bigint not null references partidos(id) on delete cascade,
  equipo_id                  bigint not null references equipos(id),
  rival_id                   bigint not null references equipos(id),
  es_local                   boolean not null,
  temporada                  text not null,
  liga_id                    bigint not null references ligas(id),
  fecha_utc                  timestamptz not null,
  goles                      smallint,
  goles_encajados            smallint,
  goles_1p                   smallint,
  goles_encajados_1p         smallint,
  goles_2p                   smallint,
  goles_encajados_2p         smallint,
  xg                         numeric(5,2),
  xga                        numeric(5,2),
  remates                    smallint,
  remates_concedidos         smallint,
  remates_puerta             smallint,
  remates_puerta_concedidos  smallint,
  corners                    smallint,
  corners_concedidos         smallint,
  corners_1p                 smallint,          -- nullable: sólo si la fuente lo aporta
  corners_2p                 smallint,
  faltas_cometidas           smallint,
  faltas_recibidas           smallint,
  amarillas                  smallint,
  rojas                      smallint,
  amarillas_rival            smallint,          -- "provocadas"
  rojas_rival                smallint,
  posesion                   numeric(4,1),      -- 0-100
  primary key (partido_id, equipo_id)
);
create index if not exists sep_equipo_temp_idx on stats_equipo_partido (equipo_id, temporada, fecha_utc desc);
create index if not exists sep_liga_temp_idx   on stats_equipo_partido (liga_id, temporada);

-- ---------- Stats por jugador y partido ----------------------------------------
create table if not exists stats_jugador_partido (
  partido_id        bigint not null references partidos(id) on delete cascade,
  jugador_id        bigint not null references jugadores(id),
  equipo_id         bigint not null references equipos(id),
  rival_id          bigint not null references equipos(id),
  liga_id           bigint not null references ligas(id),
  temporada         text not null,
  fecha_utc         timestamptz not null,
  es_local          boolean not null,
  es_titular        boolean not null,
  minutos           smallint not null default 0 check (minutos between 0 and 130),
  posicion          posicion_t,
  remates           smallint,
  remates_puerta    smallint,
  faltas_cometidas  smallint,
  faltas_recibidas  smallint,
  entradas          smallint,
  amarillas         smallint,
  rojas             smallint,
  goles             smallint,
  asistencias       smallint,
  xg                numeric(5,2),
  xgot              numeric(5,2),
  primary key (partido_id, jugador_id)
);
create index if not exists sjp_jugador_temp_idx on stats_jugador_partido (jugador_id, temporada, fecha_utc desc);
create index if not exists sjp_equipo_temp_idx  on stats_jugador_partido (equipo_id, temporada, fecha_utc desc);
create index if not exists sjp_liga_temp_idx    on stats_jugador_partido (liga_id, temporada);

-- ---------- Log del ETL -----------------------------------------------------------
create table if not exists sync_log (
  id                    bigint generated always as identity primary key,
  liga_id               bigint references ligas(id),
  ejecutado_en          timestamptz not null default now(),
  tarea                 text not null default 'diaria',   -- 'diaria' | 'onces' | 'backfill'
  estado                sync_estado_t not null,
  partidos_nuevos       integer not null default 0,
  partidos_reintentados integer not null default 0,
  detalle               jsonb not null default '{}'::jsonb
);
create index if not exists sync_log_liga_idx on sync_log (liga_id, ejecutado_en desc);

-- ---------- Datos de usuario (con cuenta; invitados usan localStorage) ------------
create table if not exists seguimiento_lineas (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  modo            text not null check (modo in ('partido','radar')),
  partido_id      bigint references partidos(id) on delete set null,
  tipo_objetivo   text not null check (tipo_objetivo in ('jugador','equipo','partido')),
  jugador_id      bigint references jugadores(id),
  equipo_id       bigint references equipos(id),
  mercado         text not null,                 -- clave de docs/CONTRACTS.md
  linea           numeric(5,1) not null,         -- 0.5 = "1+"
  lado            text not null default 'mas' check (lado in ('mas','menos')),
  p_modelo        numeric(5,4),                  -- probabilidad del modelo al guardar
  cuota_manual    numeric(6,2),
  ev_calculado    numeric(6,4),                  -- 0.072 = +7,2 %
  stake_u         numeric(5,2),
  stake_eur       numeric(8,2),
  nota            text,
  estado          text not null default 'pendiente'
                  check (estado in ('pendiente','verde','rojo','anulada')),
  valor_real      numeric(6,2),
  resuelta_en     timestamptz,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  client_id       text,                          -- id local (sincronización localStorage ⇄ cuenta)
  check (
    (tipo_objetivo = 'jugador' and jugador_id is not null) or
    (tipo_objetivo = 'equipo'  and equipo_id  is not null) or
    (tipo_objetivo = 'partido' and partido_id is not null)
  ),
  unique (user_id, client_id)
);
create index if not exists seg_user_idx      on seguimiento_lineas (user_id, creado_en desc);
create index if not exists seg_pendiente_idx on seguimiento_lineas (estado, partido_id);

create table if not exists preferencias_usuario (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  banca          jsonb not null default '{}'::jsonb,   -- misma forma que BancaConfig (web/src/lib/banca)
  actualizado_en timestamptz not null default now()
);

-- ============ supabase/migrations/0002_rls.sql ============
-- =============================================================================
-- 0002 · Row Level Security
--  * Tablas estadísticas: SELECT público (anon + authenticated). Sin políticas de
--    escritura => sólo la service_role (ETL, entorno privado) puede escribir,
--    porque service_role ignora RLS.
--  * Datos de usuario: cada usuario sólo ve/modifica lo suyo (auth.uid()).
-- =============================================================================
do $$
declare t text;
begin
  foreach t in array array['ligas','equipos','jugadores','arbitros','partidos',
                           'partido_onces','stats_equipo_partido','stats_jugador_partido']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists lectura_publica on %I', t);
    execute format('create policy lectura_publica on %I for select to anon, authenticated using (true)', t);
    execute format('revoke insert, update, delete, truncate on %I from anon, authenticated', t);
    execute format('grant select on %I to anon, authenticated', t);
  end loop;
end $$;

-- sync_log: interno (sólo service_role). Se expone el último estado vía vista.
alter table sync_log enable row level security;
revoke all on sync_log from anon, authenticated;

-- seguimiento_lineas: privado por usuario
alter table seguimiento_lineas enable row level security;
drop policy if exists seg_select on seguimiento_lineas;
drop policy if exists seg_insert on seguimiento_lineas;
drop policy if exists seg_update on seguimiento_lineas;
drop policy if exists seg_delete on seguimiento_lineas;
create policy seg_select on seguimiento_lineas for select to authenticated using (user_id = auth.uid());
create policy seg_insert on seguimiento_lineas for insert to authenticated with check (user_id = auth.uid());
create policy seg_update on seguimiento_lineas for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy seg_delete on seguimiento_lineas for delete to authenticated using (user_id = auth.uid());
revoke all on seguimiento_lineas from anon;
grant select, insert, update, delete on seguimiento_lineas to authenticated;

-- preferencias_usuario: privado por usuario
alter table preferencias_usuario enable row level security;
drop policy if exists pref_all on preferencias_usuario;
create policy pref_all on preferencias_usuario for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on preferencias_usuario from anon;
grant select, insert, update, delete on preferencias_usuario to authenticated;

-- ============ supabase/migrations/0003_views.sql ============
-- =============================================================================
-- 0003 · Vistas agregadas (security_invoker => respetan RLS del que consulta)
-- =============================================================================

-- Medias por equipo y temporada, total / casa / fuera. Una fila por condición.
create or replace view v_equipo_temporada with (security_invoker = true) as
select
  s.equipo_id, s.liga_id, s.temporada,
  case when grouping(s.es_local) = 1 then 'total'
       when s.es_local then 'local' else 'visitante' end           as condicion,
  count(*)::int                                                     as partidos,
  avg(s.goles)::numeric(6,3)                     as goles,
  avg(s.goles_encajados)::numeric(6,3)           as goles_encajados,
  avg(s.goles_1p)::numeric(6,3)                  as goles_1p,
  avg(s.goles_encajados_1p)::numeric(6,3)        as goles_encajados_1p,
  avg(s.goles_2p)::numeric(6,3)                  as goles_2p,
  avg(s.goles_encajados_2p)::numeric(6,3)        as goles_encajados_2p,
  avg(s.xg)::numeric(6,3)                        as xg,
  avg(s.xga)::numeric(6,3)                       as xga,
  avg(s.remates)::numeric(6,3)                   as remates,
  avg(s.remates_concedidos)::numeric(6,3)        as remates_concedidos,
  avg(s.remates_puerta)::numeric(6,3)            as remates_puerta,
  avg(s.remates_puerta_concedidos)::numeric(6,3) as remates_puerta_concedidos,
  avg(s.corners)::numeric(6,3)                   as corners,
  avg(s.corners_concedidos)::numeric(6,3)        as corners_concedidos,
  avg(s.faltas_cometidas)::numeric(6,3)          as faltas_cometidas,
  avg(s.faltas_recibidas)::numeric(6,3)          as faltas_recibidas,
  avg(coalesce(s.amarillas,0) + coalesce(s.rojas,0))::numeric(6,3)             as tarjetas,
  avg(coalesce(s.amarillas_rival,0) + coalesce(s.rojas_rival,0))::numeric(6,3) as tarjetas_rival,
  avg(s.posesion)::numeric(6,3)                  as posesion,
  avg(case when s.goles > 0 and s.goles_encajados > 0 then 1 else 0 end)::numeric(6,3) as btts_rate
from stats_equipo_partido s
join partidos p on p.id = s.partido_id and p.stats_completas
group by grouping sets ((s.equipo_id, s.liga_id, s.temporada),
                        (s.equipo_id, s.liga_id, s.temporada, s.es_local));

-- Medias de la liga por equipo-partido (denominador del "factor rival").
create or replace view v_liga_medias with (security_invoker = true) as
select
  s.liga_id, s.temporada,
  case when grouping(s.es_local) = 1 then 'total'
       when s.es_local then 'local' else 'visitante' end as condicion,
  count(*)::int                                          as filas,
  avg(s.goles)::numeric(6,3)            as goles,
  avg(s.goles_1p)::numeric(6,3)         as goles_1p,
  avg(s.xg)::numeric(6,3)               as xg,
  avg(s.remates)::numeric(6,3)          as remates,
  avg(s.remates_puerta)::numeric(6,3)   as remates_puerta,
  avg(s.corners)::numeric(6,3)          as corners,
  avg(s.faltas_cometidas)::numeric(6,3) as faltas_cometidas,
  avg(s.faltas_recibidas)::numeric(6,3) as faltas_recibidas,
  avg(coalesce(s.amarillas,0) + coalesce(s.rojas,0))::numeric(6,3) as tarjetas,
  avg(s.posesion)::numeric(6,3)         as posesion
from stats_equipo_partido s
join partidos p on p.id = s.partido_id and p.stats_completas
group by grouping sets ((s.liga_id, s.temporada), (s.liga_id, s.temporada, s.es_local));

-- Perfil de árbitro por temporada (todas sus ligas cargadas).
create or replace view v_arbitro_temporada with (security_invoker = true) as
with por_partido as (
  select p.arbitro_id, p.temporada, p.id as partido_id,
         sum(s.faltas_cometidas)                                  as faltas,
         sum(coalesce(s.amarillas,0))                             as amarillas,
         sum(coalesce(s.rojas,0))                                 as rojas,
         coalesce(p.penaltis_local,0) + coalesce(p.penaltis_visitante,0) as penaltis
  from partidos p
  join stats_equipo_partido s on s.partido_id = p.id
  where p.arbitro_id is not null and p.stats_completas
  group by p.arbitro_id, p.temporada, p.id
)
select arbitro_id, temporada,
       count(*)::int                    as partidos,
       avg(faltas)::numeric(6,2)        as faltas_pp,
       avg(amarillas)::numeric(6,2)     as amarillas_pp,
       avg(rojas)::numeric(6,3)         as rojas_pp,
       avg(amarillas + rojas)::numeric(6,2) as tarjetas_pp,
       sum(penaltis)::int               as penaltis,
       avg(penaltis)::numeric(6,3)      as penaltis_pp
from por_partido
group by arbitro_id, temporada;

-- Estado público del ETL (última ejecución por liga), sin el detalle interno.
create or replace view v_estado_sync as
select distinct on (l.id)
  l.id as liga_id, l.nombre, sl.ejecutado_en, sl.estado, sl.tarea
from ligas l
left join sync_log sl on sl.liga_id = l.id
order by l.id, sl.ejecutado_en desc nulls last;
-- v_estado_sync es security definer a propósito (sync_log es privado); expone sólo columnas inocuas.
grant select on v_estado_sync to anon, authenticated;

grant select on v_equipo_temporada, v_liga_medias, v_arbitro_temporada to anon, authenticated;

-- ============ supabase/migrations/0004_resolver_lineas.sql ============
-- =============================================================================
-- 0004 · Resolución automática de líneas seguidas (modo 'partido').
-- Llamada por el ETL (service_role) vía RPC: select resolver_lineas_pendientes();
-- Claves de mercado: docs/CONTRACTS.md (deben coincidir con web/src/lib/mercados.ts
-- y etl/futbol_etl/mercados.py).
-- Reglas:
--   * jugador sin minutos o sin fila de stats  -> 'anulada' (regla habitual de props)
--   * partido cancelado                        -> 'anulada'
--   * lado 'mas': verde si valor_real > linea; 'menos': verde si valor_real < linea
--   * línea entera y valor_real = línea        -> 'anulada' (push)
-- =============================================================================

create or replace function valor_mercado_jugador(s stats_jugador_partido, mercado text)
returns numeric language sql immutable as $$
  select case mercado
    when 'remates'           then s.remates
    when 'remates_puerta'    then s.remates_puerta
    when 'faltas_cometidas'  then s.faltas_cometidas
    when 'faltas_recibidas'  then s.faltas_recibidas
    when 'entradas'          then s.entradas
    when 'tarjetas'          then coalesce(s.amarillas,0) + coalesce(s.rojas,0)
    when 'goles'             then s.goles
    when 'asistencias'       then s.asistencias
    when 'goles_asistencias' then coalesce(s.goles,0) + coalesce(s.asistencias,0)
    else null end::numeric
$$;

create or replace function valor_mercado_equipo(s stats_equipo_partido, mercado text)
returns numeric language sql immutable as $$
  select case mercado
    when 'goles'             then s.goles
    when 'goles_1p'          then s.goles_1p
    when 'corners'           then s.corners
    when 'tarjetas'          then coalesce(s.amarillas,0) + coalesce(s.rojas,0)
    when 'remates'           then s.remates
    when 'remates_puerta'    then s.remates_puerta
    when 'faltas_cometidas'  then s.faltas_cometidas
    else null end::numeric
$$;

create or replace function resolver_lineas_pendientes()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v numeric;
  sj stats_jugador_partido;
  se stats_equipo_partido;
  a stats_equipo_partido;
  b stats_equipo_partido;
  nuevo text;
  n integer := 0;
begin
  for r in
    select l.*, p.estado as p_estado, p.stats_completas, p.local_id, p.visitante_id
    from seguimiento_lineas l
    join partidos p on p.id = l.partido_id
    where l.estado = 'pendiente' and l.modo = 'partido'
      and (p.stats_completas or p.estado = 'cancelado')
  loop
    v := null; nuevo := null;

    if r.p_estado = 'cancelado' then
      nuevo := 'anulada';
    elsif r.tipo_objetivo = 'jugador' then
      select * into sj from stats_jugador_partido
       where partido_id = r.partido_id and jugador_id = r.jugador_id;
      if not found or coalesce(sj.minutos,0) = 0 then
        nuevo := 'anulada';
      else
        v := valor_mercado_jugador(sj, r.mercado);
      end if;
    elsif r.tipo_objetivo = 'equipo' then
      select * into se from stats_equipo_partido
       where partido_id = r.partido_id and equipo_id = r.equipo_id;
      if found then v := valor_mercado_equipo(se, r.mercado); end if;
    elsif r.tipo_objetivo = 'partido' then
      select * into a from stats_equipo_partido where partido_id = r.partido_id and equipo_id = r.local_id;
      select * into b from stats_equipo_partido where partido_id = r.partido_id and equipo_id = r.visitante_id;
      if a.partido_id is not null and b.partido_id is not null then
        v := case r.mercado
          when 'goles_total'      then a.goles + b.goles
          when 'goles_1p_total'   then a.goles_1p + b.goles_1p
          when 'corners_total'    then a.corners + b.corners
          when 'tarjetas_total'   then coalesce(a.amarillas,0)+coalesce(a.rojas,0)+coalesce(b.amarillas,0)+coalesce(b.rojas,0)
          when 'remates_total'    then a.remates + b.remates
          when 'faltas_total'     then a.faltas_cometidas + b.faltas_cometidas
          when 'btts'             then case when a.goles > 0 and b.goles > 0 then 1 else 0 end
          else null end;
      end if;
    end if;

    if nuevo is null then
      if v is null then
        continue;  -- falta el dato: se reintentará en la próxima ejecución
      elsif v = r.linea then
        nuevo := 'anulada';
      elsif (r.lado = 'mas' and v > r.linea) or (r.lado = 'menos' and v < r.linea) then
        nuevo := 'verde';
      else
        nuevo := 'rojo';
      end if;
    end if;

    update seguimiento_lineas
       set estado = nuevo, valor_real = v, resuelta_en = now(), actualizado_en = now()
     where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function resolver_lineas_pendientes() from public, anon, authenticated;

-- ============ supabase/migrations/0005_btts_null.sql ============
-- =============================================================================
-- 0005 · BTTS con marcador desconocido (goles NULL) => valor NULL, no 0.
-- En 0004 'case when a.goles > 0 and b.goles > 0 then 1 else 0 end' convertía un NULL
-- en 0 y resolvía la línea (más → rojo, menos → verde), mientras que las réplicas
-- web/src/lib/mercados.ts (valorMercadoPartido) y etl/futbol_etl/mercados.py
-- (valor_mercado_partido) devuelven null y la dejan 'pendiente' (reintento).
-- Ahora las tres capas coinciden; lo verifica el golden compartido
-- docs/contratos/resolver_casos.json (tests de pytest y vitest).
-- También v_equipo_temporada.btts_rate ignora los partidos sin marcador conocido.
-- Re-ejecutable: sólo `create or replace`.
-- =============================================================================

create or replace view v_equipo_temporada with (security_invoker = true) as
select
  s.equipo_id, s.liga_id, s.temporada,
  case when grouping(s.es_local) = 1 then 'total'
       when s.es_local then 'local' else 'visitante' end           as condicion,
  count(*)::int                                                     as partidos,
  avg(s.goles)::numeric(6,3)                     as goles,
  avg(s.goles_encajados)::numeric(6,3)           as goles_encajados,
  avg(s.goles_1p)::numeric(6,3)                  as goles_1p,
  avg(s.goles_encajados_1p)::numeric(6,3)        as goles_encajados_1p,
  avg(s.goles_2p)::numeric(6,3)                  as goles_2p,
  avg(s.goles_encajados_2p)::numeric(6,3)        as goles_encajados_2p,
  avg(s.xg)::numeric(6,3)                        as xg,
  avg(s.xga)::numeric(6,3)                       as xga,
  avg(s.remates)::numeric(6,3)                   as remates,
  avg(s.remates_concedidos)::numeric(6,3)        as remates_concedidos,
  avg(s.remates_puerta)::numeric(6,3)            as remates_puerta,
  avg(s.remates_puerta_concedidos)::numeric(6,3) as remates_puerta_concedidos,
  avg(s.corners)::numeric(6,3)                   as corners,
  avg(s.corners_concedidos)::numeric(6,3)        as corners_concedidos,
  avg(s.faltas_cometidas)::numeric(6,3)          as faltas_cometidas,
  avg(s.faltas_recibidas)::numeric(6,3)          as faltas_recibidas,
  avg(coalesce(s.amarillas,0) + coalesce(s.rojas,0))::numeric(6,3)             as tarjetas,
  avg(coalesce(s.amarillas_rival,0) + coalesce(s.rojas_rival,0))::numeric(6,3) as tarjetas_rival,
  avg(s.posesion)::numeric(6,3)                  as posesion,
  -- NULL si falta algún marcador: avg() lo ignora (igual que valorMercadoPartidoDesdeFila en TS).
  avg(case when s.goles is null or s.goles_encajados is null then null
           when s.goles > 0 and s.goles_encajados > 0 then 1 else 0 end)::numeric(6,3) as btts_rate
from stats_equipo_partido s
join partidos p on p.id = s.partido_id and p.stats_completas
group by grouping sets ((s.equipo_id, s.liga_id, s.temporada),
                        (s.equipo_id, s.liga_id, s.temporada, s.es_local));

create or replace function resolver_lineas_pendientes()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v numeric;
  sj stats_jugador_partido;
  se stats_equipo_partido;
  a stats_equipo_partido;
  b stats_equipo_partido;
  nuevo text;
  n integer := 0;
begin
  for r in
    select l.*, p.estado as p_estado, p.stats_completas, p.local_id, p.visitante_id
    from seguimiento_lineas l
    join partidos p on p.id = l.partido_id
    where l.estado = 'pendiente' and l.modo = 'partido'
      and (p.stats_completas or p.estado = 'cancelado')
  loop
    v := null; nuevo := null;

    if r.p_estado = 'cancelado' then
      nuevo := 'anulada';
    elsif r.tipo_objetivo = 'jugador' then
      select * into sj from stats_jugador_partido
       where partido_id = r.partido_id and jugador_id = r.jugador_id;
      if not found or coalesce(sj.minutos,0) = 0 then
        nuevo := 'anulada';
      else
        v := valor_mercado_jugador(sj, r.mercado);
      end if;
    elsif r.tipo_objetivo = 'equipo' then
      select * into se from stats_equipo_partido
       where partido_id = r.partido_id and equipo_id = r.equipo_id;
      if found then v := valor_mercado_equipo(se, r.mercado); end if;
    elsif r.tipo_objetivo = 'partido' then
      select * into a from stats_equipo_partido where partido_id = r.partido_id and equipo_id = r.local_id;
      select * into b from stats_equipo_partido where partido_id = r.partido_id and equipo_id = r.visitante_id;
      if a.partido_id is not null and b.partido_id is not null then
        v := case r.mercado
          when 'goles_total'      then a.goles + b.goles
          when 'goles_1p_total'   then a.goles_1p + b.goles_1p
          when 'corners_total'    then a.corners + b.corners
          when 'tarjetas_total'   then coalesce(a.amarillas,0)+coalesce(a.rojas,0)+coalesce(b.amarillas,0)+coalesce(b.rojas,0)
          when 'remates_total'    then a.remates + b.remates
          when 'faltas_total'     then a.faltas_cometidas + b.faltas_cometidas
          when 'btts'             then case when a.goles is null or b.goles is null then null
                                        when a.goles > 0 and b.goles > 0 then 1 else 0 end
          else null end;
      end if;
    end if;

    if nuevo is null then
      if v is null then
        continue;  -- falta el dato: se reintentará en la próxima ejecución
      elsif v = r.linea then
        nuevo := 'anulada';
      elsif (r.lado = 'mas' and v > r.linea) or (r.lado = 'menos' and v < r.linea) then
        nuevo := 'verde';
      else
        nuevo := 'rojo';
      end if;
    end if;

    update seguimiento_lineas
       set estado = nuevo, valor_real = v, resuelta_en = now(), actualizado_en = now()
     where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function resolver_lineas_pendientes() from public, anon, authenticated;

-- ============ supabase/seed.sql ============
-- Ligas iniciales (7). fuente_id = 'fotmob:<leagueId>'. Idempotente.
insert into ligas (slug, nombre, pais, nivel, tipo, fuente_id, activa, orden) values
  ('premier-league',     'Premier League',      'Inglaterra', 1, 'liga', 'fotmob:47',  true, 1),
  ('laliga',             'LaLiga EA Sports',    'España',     1, 'liga', 'fotmob:87',  true, 2),
  ('serie-a',            'Serie A',             'Italia',     1, 'liga', 'fotmob:55',  true, 3),
  ('bundesliga',         'Bundesliga',          'Alemania',   1, 'liga', 'fotmob:54',  true, 4),
  ('ligue-1',            'Ligue 1',             'Francia',    1, 'liga', 'fotmob:53',  true, 5),
  ('championship',       'EFL Championship',    'Inglaterra', 2, 'liga', 'fotmob:48',  true, 6),
  ('laliga-hypermotion', 'LaLiga Hypermotion',  'España',     2, 'liga', 'fotmob:140', true, 7)
on conflict (slug) do update set
  nombre = excluded.nombre, pais = excluded.pais, nivel = excluded.nivel,
  tipo = excluded.tipo, fuente_id = excluded.fuente_id, orden = excluded.orden;
