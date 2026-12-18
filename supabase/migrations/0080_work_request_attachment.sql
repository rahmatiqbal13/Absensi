-- supabase/migrations/0080_work_request_attachment.sql
--
-- Surat tugas for dinas luar. Stored like leave attachments (0038): the object
-- lives in the private `leave-attachments` bucket under `dinas/<employee_id>/`,
-- written and read only by the server with the service role; the approver / HR
-- open it through a short-lived signed URL. This column holds the object path.
-- Existing rows stay null (filed before an attachment was asked for).

alter table public.work_requests add column if not exists lampiran_url text;
