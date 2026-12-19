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
