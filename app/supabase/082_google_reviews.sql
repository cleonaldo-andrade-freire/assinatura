-- Avaliações no Google: link de avaliação da clínica, pedidos de avaliação
-- enviados ao paciente (envio manual pelo WhatsApp, um a um) e a conexão com
-- o Perfil da Empresa no Google (ler avaliações e responder pelo sistema).

-- Link "escrever avaliação" do Perfil da Empresa (ex.: https://g.page/r/XXXX/review).
alter table clinics add column if not exists google_review_url text;

-- Cada pedido de avaliação enviado. O paciente recebe um link nosso
-- (/avaliar/<token>) — tem logo da clínica no cartão de prévia, o que deixa o
-- link clicável no iPhone — que registra o clique e leva para o Google.
create table if not exists review_requests (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null references clinics(id) on delete cascade,
  appointment_id uuid references appointments(id) on delete set null,
  patient_id     uuid references patients(id) on delete set null,
  patient_name   text not null,
  patient_phone  text not null,
  token          uuid not null unique default gen_random_uuid(),
  sent_by        uuid references auth.users(id) on delete set null,
  sent_at        timestamptz not null default now(),
  clicked_at     timestamptz
);

create index if not exists review_requests_clinic_sent_idx on review_requests(clinic_id, sent_at desc);
create index if not exists review_requests_patient_idx on review_requests(clinic_id, patient_id) where patient_id is not null;
create index if not exists review_requests_phone_idx on review_requests(clinic_id, patient_phone);

alter table review_requests enable row level security;

create policy "manage own clinic review requests" on review_requests
  for all using (clinic_id in (select clinic_id from profiles where id = auth.uid()));

-- Conexão OAuth com o Google Perfil da Empresa. Guarda o refresh token — só o
-- servidor (service role) lê esta tabela: RLS ligado e nenhuma política.
create table if not exists clinic_google_business (
  clinic_id       uuid primary key references clinics(id) on delete cascade,
  refresh_token   text not null,
  google_email    text,
  -- "accounts/123" e "locations/456" (formato da API). Nulos até escolher o perfil.
  account_name    text,
  location_name   text,
  location_title  text,
  connected_at    timestamptz not null default now()
);

alter table clinic_google_business enable row level security;
