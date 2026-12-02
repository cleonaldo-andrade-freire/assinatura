-- Assinatura remota: a dentista toca "Assinar pelo PC de casa" no iPhone, o
-- backend cria um pedido aqui, e o agente de assinatura que fica ligado no PC
-- de casa busca o pedido (conexão de SAÍDA, a cada ~10 s — sem túnel, sem
-- porta aberta), assina com o Certisign Desktop (push de aprovação no app
-- Certisign) e devolve a assinatura. Ver agent/REMOTE_SIGNING.md.
--
-- Esta tabela também é a trilha de auditoria: nunca é apagada pelo app —
-- quem pediu, qual documento, hash, quando e o resultado.

create table remote_sign_jobs (
  id                   uuid primary key default gen_random_uuid(),
  clinic_id            uuid not null references clinics(id) on delete cascade,
  document_type        text not null check (document_type in ('prescription', 'certificate')),
  document_id          uuid not null,
  status               text not null default 'pendente'
                        check (status in ('pendente', 'aguardando_aprovacao', 'assinado', 'erro', 'expirado')),
  -- Status do documento antes do pedido (pendente_assinatura/falha) — é pra
  -- ele que o documento volta se a assinatura for recusada/expirar, senão
  -- ficaria preso em 'aguardando_assinatura'.
  previous_document_status text not null,
  signature_session_id uuid,
  -- Hash (base64) que o agente recebeu pra assinar e SHA-256 do PDF final.
  hash_to_sign_base64  text,
  signed_pdf_sha256    text,
  error_message        text,
  requested_by         uuid references profiles(id) on delete set null,
  created_at           timestamptz not null default now(),
  claimed_at           timestamptz,
  finished_at          timestamptz
);

create index remote_sign_jobs_clinic_idx on remote_sign_jobs(clinic_id, created_at desc);

-- No máximo um pedido em andamento por documento.
create unique index remote_sign_jobs_active_doc_idx on remote_sign_jobs(document_type, document_id)
  where status in ('pendente', 'aguardando_aprovacao');

alter table remote_sign_jobs enable row level security;
create policy "read own remote sign jobs" on remote_sign_jobs
  for select using (clinic_id in (select clinic_id from profiles where id = auth.uid()));

-- Heartbeat do agente: cada consulta do PC de casa atualiza last_seen_at. É o
-- que deixa o iPhone dizer "PC de casa offline" sem tentar à toa.
create table remote_signing_agents (
  clinic_id         uuid primary key references clinics(id) on delete cascade,
  last_seen_at      timestamptz not null,
  agent_version     text,
  cert_holder       text,
  cert_not_after    timestamptz,
  last_error        text
);

alter table remote_signing_agents enable row level security;
create policy "read own remote signing agent" on remote_signing_agents
  for select using (clinic_id in (select clinic_id from profiles where id = auth.uid()));

-- Nonces já usados nas chamadas assinadas (HMAC) do agente — rejeita
-- requisição repetida. Linhas com mais de 10 min são apagadas pelo próprio
-- endpoint (a janela de timestamp aceita é bem menor que isso).
create table remote_signing_nonces (
  nonce       text primary key,
  created_at  timestamptz not null default now()
);

alter table remote_signing_nonces enable row level security;
-- Sem policy: só a service role (backend) acessa.
