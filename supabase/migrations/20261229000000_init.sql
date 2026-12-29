-- Bebé al día: una familia, sus personas y los registros compartidos.
-- Se entra con sesión anónima + código de invitación. Sin código no se ve nada.

create schema if not exists private;
revoke all on schema private from public;

create table public.families (
  id uuid primary key default gen_random_uuid(),
  baby_name text not null check (length(baby_name) between 1 and 60),
  birth_date date not null,
  sex text not null default 'M' check (sex in ('M', 'F')), -- para las curvas de la OMS
  photo text check (photo is null or (length(photo) < 200000 and photo like 'data:image/jpeg;base64,%')),
  created_at timestamptz not null default now()
);

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  role text not null check (role in ('admin', 'carer')),
  created_at timestamptz not null default now()
);
create index members_family on public.members (family_id);

create table private.invites (
  code text primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  role text not null check (role in ('admin', 'carer')),
  unique (family_id, role)
);

create table public.events (
  id uuid primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  type text not null check (length(type) between 1 and 30),
  started_at timestamptz not null,
  ended_at timestamptz,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and length(data::text) < 20000),
  note text check (length(note) <= 2000),
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text not null default '',
  updated_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create index events_sync on public.events (family_id, updated_at, id);
create index events_created_by on public.events (created_by);

-- Funciones auxiliares (security definer para no recursar en RLS)
create function private.my_family() returns uuid
language sql stable security definer set search_path = '' as
$$ select family_id from public.members where user_id = (select auth.uid()) $$;

create function private.my_admin_family() returns uuid
language sql stable security definer set search_path = '' as
$$ select family_id from public.members where user_id = (select auth.uid()) and role = 'admin' $$;

-- 12 caracteres hexadecimales al azar (48 bits)
create function private.new_code() returns text
language sql volatile set search_path = '' as
$$ select upper(left(replace(gen_random_uuid()::text, '-', ''), 12)) $$;

-- Autoría y fechas las pone el servidor, no el teléfono.
create function private.stamp_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  select name into who from public.members where user_id = auth.uid();
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_by_name := coalesce(who, '');
    new.created_at := now();
  else
    new.id := old.id;
    new.family_id := old.family_id;
    new.created_by := case when pg_trigger_depth() > 1 then new.created_by else old.created_by end;
    new.created_by_name := old.created_by_name;
    new.created_at := old.created_at;
  end if;
  new.updated_by_name := coalesce(who, new.updated_by_name, '');
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger stamp_event before insert or update on public.events
  for each row execute function private.stamp_event();

-- Seguridad por fila
alter table public.families enable row level security;
alter table public.members enable row level security;
alter table public.events enable row level security;
alter table private.invites enable row level security;

create policy "ver mi familia" on public.families for select to authenticated
  using (id = (select private.my_family()));
create policy "admin edita" on public.families for update to authenticated
  using (id = (select private.my_admin_family())) with check (id = (select private.my_admin_family()));
create policy "ver personas" on public.members for select to authenticated
  using (family_id = (select private.my_family()));
create policy "ver registros" on public.events for select to authenticated
  using (family_id = (select private.my_family()));
create policy "cargar registros" on public.events for insert to authenticated
  with check (family_id = (select private.my_family()));
create policy "editar registros" on public.events for update to authenticated
  using (family_id = (select private.my_family())) with check (family_id = (select private.my_family()));

revoke all on public.families, public.members, public.events from public, anon, authenticated;
grant select, update (baby_name, birth_date, sex, photo) on public.families to authenticated;
grant select on public.members to authenticated;
grant select, insert, update on public.events to authenticated;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.my_family(), private.my_admin_family() to authenticated;

-- API
create function public.join_family(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv private.invites;
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  select * into inv from private.invites
    where code = upper(regexp_replace(p_code, '[^0-9A-Za-z]', '', 'g'));
  if not found then raise exception 'codigo_invalido'; end if;
  insert into public.members (user_id, family_id, name, role)
    values (auth.uid(), inv.family_id, trim(p_name), inv.role)
    on conflict (user_id) do update
      set family_id = excluded.family_id, name = excluded.name, role = excluded.role;
  return inv.family_id;
end $$;

create function public.my_invites() returns table (role text, code text)
language sql stable security definer set search_path = '' as
$$ select i.role, i.code from private.invites i where i.family_id = private.my_admin_family() $$;

-- Saca a alguien y cambia el código de su rol, para que no pueda volver a entrar.
create function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare fam uuid := private.my_admin_family(); r text;
begin
  if fam is null or p_user = auth.uid() then raise exception 'no_permitido'; end if;
  delete from public.members where user_id = p_user and family_id = fam returning role into r;
  if r is not null then
    update private.invites set code = private.new_code() where family_id = fam and role = r;
  end if;
end $$;

create function public.leave_family() returns void
language sql security definer set search_path = '' as
$$ delete from public.members where user_id = auth.uid() $$;

revoke all on function public.join_family(text, text), public.my_invites(), public.remove_member(uuid), public.leave_family() from public, anon;
grant execute on function public.join_family(text, text), public.my_invites(), public.remove_member(uuid), public.leave_family() to authenticated;

-- Alta de la familia: solo desde el SQL editor. Devuelve los dos códigos.
create function private.create_family(p_baby text, p_birth date) returns table (rol text, codigo text)
language plpgsql set search_path = '' as $$
declare f uuid;
begin
  insert into public.families (baby_name, birth_date) values (p_baby, p_birth) returning id into f;
  insert into private.invites (code, family_id, role)
    values (private.new_code(), f, 'admin'), (private.new_code(), f, 'carer');
  return query select i.role, i.code from private.invites i where i.family_id = f;
end $$;
revoke all on function private.create_family(text, date) from public;

alter publication supabase_realtime add table public.events, public.families, public.members;
