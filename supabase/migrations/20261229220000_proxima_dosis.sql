-- Aviso de la próxima dosis de un remedio, con su propia preferencia.
alter table public.alert_prefs add column med boolean;

create or replace function private.alerts_due(p_now timestamptz)
returns table (user_id uuid, key text, kind text, baby text, title text, place text, at timestamptz, hours numeric)
language sql stable security definer set search_path = '' as $$
  with m as (
    select m.user_id, m.family_id, f.baby_name,
      coalesce(p.feed, m.role = 'admin') as feed, coalesce(p.agenda, m.role = 'admin') as agenda, coalesce(p.med, m.role = 'admin') as med,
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
  union all
  -- Próxima dosis: solo cuenta la última vez que se dio cada remedio
  select m.user_id, 'med:' || d.id, 'med', m.baby_name, d.name, '', d.at, d.every
  from m cross join lateral (
    select distinct on (lower(trim(e.data ->> 'name'))) e.id, e.data ->> 'name' as name, e.started_at as at,
      case when e.data ->> 'every' ~ '^\d{1,2}$' then (e.data ->> 'every')::numeric end as every
    from public.events e
    where e.family_id = m.family_id and e.deleted_at is null and e.type = 'med' and e.data ->> 'name' <> ''
      and e.started_at <= p_now and e.started_at > p_now - interval '5 days'
    order by lower(trim(e.data ->> 'name')), e.started_at desc
  ) d
  where m.med and d.every > 0 and p_now >= d.at + d.every * interval '1 hour' and p_now < d.at + d.every * interval '1 hour' + interval '30 minutes'
$$;
