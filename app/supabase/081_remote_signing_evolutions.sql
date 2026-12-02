-- Assinatura pelo PC de casa também para a contra-assinatura ICP-Brasil da
-- dentista nas evoluções clínicas (em lote, pelo app do celular). Ver
-- agent/REMOTE_SIGNING.md.

alter table remote_sign_jobs drop constraint if exists remote_sign_jobs_document_type_check;
alter table remote_sign_jobs
  add constraint remote_sign_jobs_document_type_check
  check (document_type in ('prescription', 'certificate', 'evolution'));
