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
