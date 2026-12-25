-- Anamnese SaaS — chat clínico com IA ligado à anamnese do paciente.
-- Rode uma vez no SQL Editor do Supabase, depois da 087.
--
-- Cada pergunta da dentista e cada resposta da IA vira uma linha. O texto da
-- pergunta já é gravado sem nome, CPF, telefone e e-mail (ver
-- lib/clinicalChatText.ts). A contagem de perguntas do mês sai daqui também.

create table if not exists clinical_chat_messages (
  id            uuid primary key default gen_random_uuid(),
  clinic_id     uuid not null references clinics(id) on delete cascade,
  anamnesis_id  uuid not null references anamneses(id) on delete cascade,
  role          text not null check (role in ('user', 'assistant')),
  content       text not null,
  -- Páginas citadas na resposta: [{ "title": "...", "url": "https://..." }]
  sources       jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists clinical_chat_messages_anamnesis_idx on clinical_chat_messages(anamnesis_id, created_at);
create index if not exists clinical_chat_messages_clinic_month_idx on clinical_chat_messages(clinic_id, created_at) where role = 'user';

-- Sem policy de propósito: só a API (service key) lê e escreve, depois de
-- conferir que quem pede é a dona da clínica.
alter table clinical_chat_messages enable row level security;
