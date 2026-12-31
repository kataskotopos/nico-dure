-- Recordatorios de todos los días (vitamina, probiótico): la lista es de la familia y la editan los admins.
-- Lo que se marca se guarda como un remedio más en events, con data.daily.
alter table public.families add column daily jsonb not null
  default '[{"name": "Vitamina", "on": true}, {"name": "Probiótico", "on": true}]'
  check (jsonb_typeof(daily) = 'array' and jsonb_array_length(daily) <= 8 and pg_column_size(daily) < 2000);
grant update (daily) on public.families to authenticated;
