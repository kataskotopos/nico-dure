-- Avisos: cada teléfono elige qué recibir. Sin fila (o con null) vale lo de su rol:
-- prendidos para la familia, apagados para quien cuida.
create table public.alert_prefs (
  user_id uuid primary key default auth.uid() references public.members (user_id) on delete cascade,
  feed boolean,
  feed_hours numeric not null default 3 check (feed_hours between 0.5 and 12),
  feed_from text not null default 'teta' check (feed_from in ('teta', 'toma')), -- toma = también el biberón
  agenda boolean
);
create table public.push_subs (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) < 2000),
  user_id uuid not null references public.members (user_id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  tz text not null default 'America/Argentina/Buenos_Aires' check (length(tz) < 60)
);
create index push_subs_user on public.push_subs (user_id);
create index events_by_type on public.events (family_id, type, started_at desc) where deleted_at is null;

create table private.push_config (
  id boolean primary key default true check (id),
  public_key text not null,
  private_key text not null,
  cron_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  url text
);
create table private.alerts_sent (
  user_id uuid not null references public.members (user_id) on delete cascade,
  key text not null,
  at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.alert_prefs enable row level security;
alter table public.push_subs enable row level security;
alter table private.push_config enable row level security;
alter table private.alerts_sent enable row level security;
create policy "mis avisos" on public.alert_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "ver mi push" on public.push_subs for select to authenticated using (user_id = (select auth.uid()));
create policy "borrar mi push" on public.push_subs for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.alert_prefs, public.push_subs from public, anon, authenticated;
grant select, insert, update on public.alert_prefs to authenticated;
grant select, delete on public.push_subs to authenticated;

-- El mismo teléfono puede volver a entrar como otra persona: la suscripción pasa a la última.
create function public.save_push(p_endpoint text, p_p256dh text, p_auth text, p_tz text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_family() is null then raise exception 'no_permitido'; end if;
  insert into public.push_subs (endpoint, user_id, p256dh, auth, tz)
    values (p_endpoint, auth.uid(), p_p256dh, p_auth, coalesce(p_tz, 'America/Argentina/Buenos_Aires'))
    on conflict (endpoint) do update
      set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz;
end $$;

-- Lo que hay que avisar ahora, a quienes tienen push. La ventana evita avisar algo viejo.
create function private.alerts_due(p_now timestamptz)
returns table (user_id uuid, key text, kind text, baby text, title text, place text, at timestamptz, hours numeric)
language sql stable security definer set search_path = '' as $$
  with m as (
    select m.user_id, m.family_id, f.baby_name,
      coalesce(p.feed, m.role = 'admin') as feed, coalesce(p.agenda, m.role = 'admin') as agenda,
      coalesce(p.feed_hours, 3) as hours, coalesce(p.feed_from, 'teta') as feed_from
    from public.members m
    join public.families f on f.id = m.family_id
    left join public.alert_prefs p on p.user_id = m.user_id
    where exists (select 1 from public.push_subs s where s.user_id = m.user_id)
  )
  select m.user_id, 'toma:' || l.id, m.feed_from, m.baby_name, '', '', l.at, m.hours
  from m cross join lateral (
    -- Con el cronómetro andando no hay fin y no se avisa; frenado sin guardar, cuenta desde que frenó
    select e.id, coalesce(e.ended_at, case when e.data #>> '{segments,-1,end}' ~ '^\d{10,15}(\.\d+)?$'
      then to_timestamp((e.data #>> '{segments,-1,end}')::numeric / 1000) end) as at
    from public.events e
    where e.family_id = m.family_id and e.deleted_at is null and e.started_at <= p_now
      and (e.type = 'feeding' or (e.type = 'bottle' and m.feed_from = 'toma'))
    order by e.started_at desc limit 1
  ) l
  where m.feed and p_now >= l.at + m.hours * interval '1 hour' and p_now < l.at + m.hours * interval '1 hour' + interval '30 minutes'
  union all
  select m.user_id, 'agenda:' || e.id || ':' || extract(epoch from e.started_at)::bigint || ':' || r.min, e.type, m.baby_name,
    coalesce(e.data ->> 'name', ''), coalesce(e.data ->> 'place', ''), e.started_at, null
  from m
  join public.events e on e.family_id = m.family_id and e.deleted_at is null and e.type in ('turno', 'vacuna')
    and e.started_at > p_now - interval '1 day' and e.started_at < p_now + interval '32 days'
    and e.data ->> 'done' is distinct from 'true'
  cross join lateral (
    select x::int as min from jsonb_array_elements_text(case when jsonb_typeof(e.data -> 'remind') = 'array' then e.data -> 'remind' else '[]' end) x
    where x ~ '^\d{1,5}$'
  ) r
  where m.agenda and p_now >= e.started_at - r.min * interval '1 minute'
    and p_now < e.started_at + case when r.min = 0 then interval '3 hours' else interval '0' end
    and e.updated_at <= e.started_at - r.min * interval '1 minute' -- cargado tarde: no hay nada que recordar
$$;

-- Reserva y devuelve lo pendiente: aunque se llame dos veces, cada aviso sale una sola vez.
create function public.claim_alerts()
returns table (endpoint text, p256dh text, auth text, tz text, user_id uuid, key text, kind text, baby text, title text, place text, at timestamptz, hours numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  delete from private.alerts_sent s where s.at < now() - interval '90 days';
  return query
  with d as (select * from private.alerts_due(now())),
  c as (insert into private.alerts_sent (user_id, key) select d.user_id, d.key from d on conflict do nothing returning user_id, key)
  select s.endpoint, s.p256dh, s.auth, s.tz, d.user_id, d.key, d.kind, d.baby, d.title, d.place, d.at, d.hours
  from c join d on d.user_id = c.user_id and d.key = c.key join public.push_subs s on s.user_id = d.user_id;
end $$;

-- Suscripciones muertas se borran; si falló el envío, se vuelve a intentar al minuto siguiente.
create function public.alerts_result(p_gone text[], p_retry jsonb) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subs where endpoint = any (p_gone);
  delete from private.alerts_sent s using jsonb_to_recordset(p_retry) as r (user_id uuid, key text)
    where s.user_id = r.user_id and s.key = r.key;
$$;

-- La primera vez guarda las claves que generó la función; después devuelve siempre las mismas.
create function public.push_keys(p_public text default null, p_private text default null)
returns table (public_key text, private_key text, cron_secret text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if p_public is not null then
    insert into private.push_config (public_key, private_key) values (p_public, p_private) on conflict do nothing;
  end if;
  return query select c.public_key, c.private_key, c.cron_secret from private.push_config c;
end $$;

-- La llama pg_cron cada minuto; solo despierta a la función si hay algo para mandar.
create function private.push_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare c private.push_config;
begin
  select * into c from private.push_config;
  if c.url is null or not exists (
    select 1 from private.alerts_due(now()) d
    where not exists (select 1 from private.alerts_sent s where s.user_id = d.user_id and s.key = d.key)
  ) then return; end if;
  perform net.http_post(url := c.url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron', c.cron_secret), body := '{}'::jsonb);
end $$;

revoke all on function public.save_push(text, text, text, text), public.claim_alerts(), public.alerts_result(text[], jsonb), public.push_keys(text, text) from public, anon, authenticated;
revoke all on function private.alerts_due(timestamptz), private.push_tick() from public;
grant execute on function public.save_push(text, text, text, text) to authenticated;
grant execute on function public.claim_alerts(), public.alerts_result(text[], jsonb), public.push_keys(text, text) to service_role;
