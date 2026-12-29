-- Lo mínimo de Supabase para probar la migración en un Postgres común.
do $$ begin
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create role authenticator login noinherit; grant anon, authenticated to authenticator;
exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid());
create function auth.uid() returns uuid language sql stable as
$$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create publication supabase_realtime;
