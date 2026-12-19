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
