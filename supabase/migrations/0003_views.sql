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
