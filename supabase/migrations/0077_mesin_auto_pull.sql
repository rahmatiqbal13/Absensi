-- Tarik otomatis dari mesin absensi (src/lib/mesin/auto-pull.ts).
-- Every hour at :15 the app queues GET_LOG_DATA for yesterday + today; the LAN
-- bridge hands it to the machine like the manual "Tarik semua absen" button.
-- Real-time push stays the main path; this catches scans missed while the
-- bridge PC or the internet was down. Same Vault secrets as 0047 / 0049.
-- To stop it:  select cron.unschedule('tarik-mesin-otomatis');

select cron.schedule(
  'tarik-mesin-otomatis',
  '15 * * * *',
  $$
  select net.http_get(
    url := (select rtrim(decrypted_secret, '/') from vault.decrypted_secrets where name = 'app_url')
      || '/api/cron/tarik-mesin',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 30000
  )
  $$
);
