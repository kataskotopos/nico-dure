\set ON_ERROR_STOP on
\set QUIET on
create schema t;
create function t.be(u uuid) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', u)::text, false) $$;
create function t.fails(q text) returns boolean language plpgsql as
$$ begin execute q; return false; exception when others then return true; end $$;
create function t.ok(c boolean, m text) returns void language plpgsql as
$$ begin if c is not true then raise exception 'FALLA: %', m; end if; raise notice 'ok  %', m; end $$;
grant usage on schema t to authenticated, anon;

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
select t.ok(t.fails($$select remove_member('00000000-0000-0000-0000-00000000000a')$$), 'cuidado no quita personas');
select t.ok(t.fails($$delete from events$$), 'nadie borra de verdad');
select t.ok(t.fails($$update members set role = 'admin'$$), 'no se sube de rol');

select t.be('00000000-0000-0000-0000-00000000000c');
select join_family((select codigo from f2 where rol = 'admin'), 'Cid');
select t.ok((select count(*) from events) = 0, 'otra familia no ve registros');
select t.ok(t.fails($$insert into events (id, family_id, type, started_at) values ('00000000-0000-0000-0000-0000000000e1', private.my_family(), 'x', now()) on conflict (id) do update set note = 'robo'$$), 'no pisa un registro ajeno');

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
