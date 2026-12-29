-- Cómo se llama quien cuida al bebé, para mostrarlo en la invitación.
alter table public.families add column carer_name text check (length(carer_name) between 1 and 40);
