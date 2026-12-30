-- Una vez desplegada la función "avisos" y abierta una vez (así crea sus claves),
-- ejecutar esto cambiando la dirección por la del proyecto.
create extension if not exists pg_cron;
create extension if not exists pg_net;
update private.push_config set url = 'https://PROYECTO.supabase.co/functions/v1/avisos';
select cron.schedule('avisos', '* * * * *', 'select private.push_tick()');
