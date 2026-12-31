\set ON_ERROR_STOP on
\set QUIET on
create schema t;
create function t.be(u uuid) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', u)::text, false) $$;
create function t.fails(q text) returns boolean language plpgsql as
$$ begin execute q; return false; exception when others then return true; end $$;
create function t.ok(c boolean, m text) returns void language plpgsql as
$$ begin if c is not true then raise exception 'FALLA: %', m; end if; raise notice 'ok  %', m; end $$;
grant usage on schema t to authenticated, anon, service_role;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
create temp table f1 as select * from private.create_family('Uno', '2026-07-01');
create temp table f2 as select * from private.create_family('Dos', '2026-07-01');
grant select on f1, f2 to authenticated;

set role authenticated;
select t.be('00000000-0000-0000-0000-00000000000a');
select t.ok((select count(*) from families) = 0, 'sin código no ve familias');
select t.ok(t.fails($$select join_family('ABC', 'x')$$), 'código inválido');
select t.ok(t.fails($$select * from private.invites$$), 'no lee la tabla de códigos');
select t.ok(t.fails($$select * from private.create_family('x', '2026-01-01')$$), 'no crea familias');
select join_family((select lower(left(codigo, 4) || '-' || substr(codigo, 5)) from f1 where rol = 'admin'), 'Ana');
select t.ok((select baby_name from families) = 'Uno', 'admin ve solo su familia');
select t.ok((select count(*) from my_invites()) = 2, 'admin ve los códigos');
insert into events (id, family_id, type, started_at) select '00000000-0000-0000-0000-0000000000e1', id, 'diaper', now() from families;
select t.ok((select created_by_name from events) = 'Ana', 'autoría puesta por el servidor');

select t.be('00000000-0000-0000-0000-00000000000b');
select join_family((select codigo from f1 where rol = 'carer'), 'Bea');
select t.ok((select count(*) from events) = 1, 'cuidado ve lo que cargó admin');
update events set note = 'hola', created_by_name = 'trampa';
select t.ok((select created_by_name || updated_by_name || note from events) = 'AnaBeahola', 'edita sin poder falsear el autor');
select t.ok((select count(*) from my_invites()) = 0, 'cuidado no ve códigos');
update families set baby_name = 'x';
select t.ok((select baby_name from families) = 'Uno', 'cuidado no edita el perfil');
update families set daily = '[]';
select t.ok((select jsonb_array_length(daily) from families) = 2, 'cuidado ve los diarios y no los edita');
select t.ok(t.fails($$select remove_member('00000000-0000-0000-0000-00000000000a')$$), 'cuidado no quita personas');
select t.ok(t.fails($$delete from events$$), 'nadie borra de verdad');
select t.ok(t.fails($$update members set role = 'admin'$$), 'no se sube de rol');

select t.be('00000000-0000-0000-0000-00000000000c');
select join_family((select codigo from f2 where rol = 'admin'), 'Cid');
select t.ok((select count(*) from events) = 0, 'otra familia no ve registros');
select t.ok(t.fails($$insert into events (id, family_id, type, started_at) values ('00000000-0000-0000-0000-0000000000e1', private.my_family(), 'x', now()) on conflict (id) do update set note = 'robo'$$), 'no pisa un registro ajeno');

-- Avisos. A = admin y B = cuidado de la familia 1; C = admin de la 2
reset role;
create function t.due(p timestamptz) returns text language sql security definer as
$$ select coalesce(string_agg(m.name || '/' || d.kind || '/' || d.title, ',' order by m.name, d.kind), '') from private.alerts_due(p) d join public.members m using (user_id) $$;
create function t.ev(p_id int, p_type text, p_start timestamptz, p_end timestamptz, p_data jsonb) returns void language sql security definer as
$$ insert into public.events (id, family_id, type, started_at, ended_at, data)
   values (('00000000-0000-0000-0000-0000000001' || lpad(p_id::text, 2, '0'))::uuid, (select family_id from public.members where name = 'Ana'), p_type, p_start, p_end, p_data) $$;
create function t.set_updated(p_id int, p timestamptz) returns void language plpgsql security definer as
$$ begin alter table public.events disable trigger user; update public.events set updated_at = p where id = ('00000000-0000-0000-0000-0000000001' || lpad(p_id::text, 2, '0'))::uuid; alter table public.events enable trigger user; end $$;
set role authenticated;
select t.be('00000000-0000-0000-0000-00000000000c');
select t.ev(1, 'feeding', now() - interval '200 min', now() - interval '181 min', '{}');
select t.ok(t.due(now()) = '', 'sin push no hay aviso');
select save_push('https://fcm.googleapis.com/c', 'k', 'a', null);
select t.be('00000000-0000-0000-0000-00000000000a');
select save_push('https://fcm.googleapis.com/a', 'k', 'a', null);
select t.be('00000000-0000-0000-0000-00000000000b');
select save_push('https://fcm.googleapis.com/b', 'k', 'a', null);
select t.ok((select count(*) from push_subs) = 1, 'cada uno ve solo su suscripción');
select t.ok(t.due(now()) = 'Ana/teta/', 'a las 3 h avisa a la familia; a quien cuida no, por defecto');
insert into alert_prefs (feed) values (true);
select t.ok(t.due(now()) = 'Ana/teta/,Bea/teta/', 'quien cuida lo puede prender');
select t.ok(t.fails($$insert into alert_prefs (user_id, feed) values ('00000000-0000-0000-0000-00000000000a', false)$$), 'nadie toca los avisos de otro');
select t.be('00000000-0000-0000-0000-00000000000a');
select t.ok((select count(*) from alert_prefs) = 0, 'ni los ve');
insert into alert_prefs (feed_hours) values (4);
select t.ok(t.due(now()) = 'Bea/teta/' and t.due(now() + interval '1 hour') = 'Ana/teta/', 'cada uno con sus horas');
select t.ok(t.due(now() + interval '3 hours') = '', 'si pasó mucho ya no avisa');
update alert_prefs set feed_hours = 3;
select t.ev(2, 'bottle', now() - interval '60 min', now() - interval '60 min', '{"ml": 90}');
select t.ok(t.due(now()) like 'Ana/teta/%', 'el biberón no cuenta si se eligió teta');
update alert_prefs set feed_from = 'toma';
select t.ok(t.due(now()) not like '%Ana%' and t.due(now() + interval '121 min') like 'Ana/toma/%', 'y cuenta si se eligió toma');
update alert_prefs set feed_from = 'teta';
select t.ev(3, 'feeding', now() - interval '5 min', null, '{"segments": [{"side": "L", "start": 1, "end": null}]}');
select t.ok(t.due(now()) = '' and t.due(now() + interval '4 hours') = '', 'con el cronómetro andando no avisa');
update events set data = jsonb_build_object('segments', jsonb_build_array(jsonb_build_object('side', 'L', 'start', 1, 'end', round(extract(epoch from now()) * 1000)))) where id::text like '%103';
select t.ok(t.due(now() + interval '181 min') like 'Ana/teta/%', 'frenado sin guardar cuenta desde que se frenó');
update alert_prefs set feed = false;
select t.ok(t.due(now() + interval '181 min') = 'Bea/teta/', 'se puede apagar');
select t.ev(4, 'turno', now() + interval '3 days', null, '{"name": "Pediatra", "remind": [1440, 120, "x"]}');
select t.ev(5, 'vacuna', now() + interval '3 days', null, '{"name": "Refuerzo", "remind": [0], "done": true}');
select t.ok(t.due(now() + interval '2 days 1 min') = 'Ana/turno/Pediatra', 'turno el día antes, solo a la familia');
select t.ok(t.due(now() + interval '2 days 23 hours') = 'Ana/turno/Pediatra,Ana/turno/Pediatra' and t.due(now() + interval '3 days 1 min') = '', 'también 2 horas antes; vacuna aplicada no');
update events set data = '{"name": "Refuerzo", "remind": [0]}' where id::text like '%105';
select t.ok(t.due(now() + interval '3 days 1 min') = 'Ana/vacuna/Refuerzo', 'vacuna pendiente, el mismo día');
select t.set_updated(4, now() + interval '2 days 1 hour');
select t.ok(t.due(now() + interval '2 days 2 hours') = '', 'cargado después de la hora del aviso, no avisa');
select t.ok(t.fails($$select claim_alerts()$$) and t.fails($$select push_keys()$$) and t.fails($$select * from private.push_config$$) and t.fails($$select private.push_tick()$$), 'un teléfono no accede a claves ni envíos');
select t.ev(6, 'med', now() - interval '9 hours', now() - interval '9 hours', '{"name": "Jarabe", "every": 8}');
select t.ok(t.due(now() - interval '1 hour' + interval '1 min') = 'Ana/med/Jarabe', 'próxima dosis a las 8 h, solo a la familia');
select t.ev(7, 'med', now() - interval '70 min', now() - interval '70 min', '{"name": " jarabe", "every": 8}');
select t.ok(t.due(now() - interval '1 hour' + interval '1 min') = '' and t.due(now() + interval '411 min') like 'Ana/med/%', 'si ya se dio otra, cuenta desde esa');
update events set data = '{"name": "Jarabe"}' where id::text like '%107';
select t.ok(t.due(now() + interval '411 min') = '', 'sin repetir no avisa');
update events set data = '{"name": "Jarabe", "every": "x"}' where id::text like '%107';
select t.ok(t.due(now() + interval '411 min') = '', 'un dato raro no rompe los avisos');
update events set data = '{"name": "Jarabe", "every": 8}' where id::text like '%107';
update alert_prefs set med = false;
select t.ok(t.due(now() + interval '411 min') = '', 'se puede apagar aparte');
update alert_prefs set feed = true;
reset role;
delete from public.events where id::text like '%103' or id::text like '%102';
set role service_role;
select t.ok((select count(*) from claim_alerts()) = 2 and (select count(*) from claim_alerts()) = 0, 'cada aviso sale una sola vez');
select t.ok((select count(*) from push_keys('p', 's')) = 1 and (select public_key from push_keys('otra', 'x')) = 'p', 'las claves no cambian');
select alerts_result(array['https://fcm.googleapis.com/b'], (select jsonb_agg(jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000000a', 'key', 'toma:00000000-0000-0000-0000-000000000101'))));
select t.ok((select string_agg(endpoint, ',') from claim_alerts()) = 'https://fcm.googleapis.com/a', 'reintenta lo que falló y borra el teléfono muerto');
reset role;
delete from public.events where id::text like '%00000001__';
set role authenticated;

select t.be('00000000-0000-0000-0000-00000000000a');
select remove_member('00000000-0000-0000-0000-00000000000b');
select t.ok((select code from my_invites() where role = 'carer') <> (select codigo from f1 where rol = 'carer'), 'al quitar a alguien cambia el código');
select t.be('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from events) = 0, 'quien fue quitado ya no ve nada');
select t.ok(t.fails($$select join_family((select codigo from f1 where rol = 'carer'), 'Bea')$$), 'ni puede volver con el código viejo');
select t.ok(t.fails($$select check_code('x')$$), 'un teléfono no puede probar códigos');
reset role;
set role anon;
select t.ok(t.fails($$select * from events$$) and t.fails($$select join_family('a', 'b')$$), 'anon no accede a nada');
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select t.ok((select created_by is null and created_by_name = 'Ana' from events), 'borrar un usuario conserva sus registros');
