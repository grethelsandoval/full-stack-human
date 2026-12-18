-- Tareas de la app, cada minuto. Se pega a mano en el editor SQL de Supabase,
-- después de las migraciones y de crear los dos secretos en Vault:
--   trabajos_url    dirección pública del sitio, con https y sin barra final
--   trabajos_clave  el mismo valor que FSH_CLAVE_TRABAJOS en Vercel
-- No va en migrations/: las pruebas no lo ejecutan. No escribas aquí la clave.

select cron.unschedule(jobid)
from cron.job
where jobname = 'fsh-trabajos';

select cron.schedule(
  'fsh-trabajos',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'trabajos_url') || '/api/trabajos',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'trabajos_clave')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);
