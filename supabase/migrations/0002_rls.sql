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
