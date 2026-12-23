-- Anamnese SaaS — parcerias com outros dentistas (geralmente 50% pra cada).
-- Rode uma vez no SQL Editor do Supabase, depois da 085.
--
-- O paciente paga o valor INTEGRAL (orçamento, débito, recibo continuam
-- iguais); pra contabilidade a receita da clínica é só a parte dela.
-- `clinic_amount` guarda essa parte em reais (valor negociado no caso, não o
-- percentual) — nulo = 100% da clínica, que é o caso de todos os registros
-- antigos.

create table if not exists partners (
  id                uuid primary key default gen_random_uuid(),
  clinic_id         uuid not null references clinics(id) on delete cascade,
  name              text not null,
  specialty         text,
  cro               text,
  -- Percentual que fica com a CLÍNICA por padrão — só pré-preenche o valor.
  default_clinic_pct numeric(5,2) not null default 50 check (default_clinic_pct >= 0 and default_clinic_pct <= 100),
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists partners_clinic_id_idx on partners(clinic_id);

alter table partners enable row level security;

drop policy if exists "manage own partners" on partners;
create policy "manage own partners" on partners
  for all using (clinic_id in (select clinic_id from profiles where id = auth.uid()));

alter table treatments add column if not exists partner_id uuid references partners(id) on delete set null;
alter table treatments add column if not exists clinic_amount numeric(10,2) check (clinic_amount >= 0);
-- Marcado no "Registrar atendimento" (vem marcado por padrão) — só registro.
alter table treatments add column if not exists partner_transfer_done_at timestamptz;

-- Parte da clínica dentro de CADA débito (um pagamento parcial divide o
-- débito, e a parte da clínica é dividida na mesma proporção).
alter table treatment_debits add column if not exists clinic_amount numeric(10,2) check (clinic_amount >= 0);
alter table treatment_debits add column if not exists partner_id uuid references partners(id) on delete set null;

-- ---- Financeiro -----------------------------------------------------------
-- `revenue_launched` passa a ser a RECEITA DA CLÍNICA (sem a parte do
-- parceiro); o bruto vem numa coluna nova no fim (create or replace view só
-- aceita acrescentar colunas no final).
create or replace view financial_monthly
with (security_invoker = on)
as
with receita as (
  select
    clinic_id,
    date_trunc('month', (created_at at time zone 'America/Sao_Paulo'))::date as month,
    sum(coalesce(clinic_amount, amount)) as revenue_launched,
    sum(amount) as revenue_launched_gross
  from treatment_debits
  group by 1, 2
),
despesa as (
  select
    clinic_id,
    date_trunc('month', due_date)::date as month,
    sum(amount) as expense_due
  from expenses
  group by 1, 2
),
locacao as (
  select
    clinic_id,
    date_trunc('month', rental_date)::date as month,
    sum(amount) as rental_revenue
  from room_rentals
  where status = 'agendada'
  group by 1, 2
),
meses as (
  select clinic_id, month from receita
  union
  select clinic_id, month from despesa
  union
  select clinic_id, month from locacao
)
select
  m.clinic_id,
  m.month,
  coalesce(r.revenue_launched, 0)::numeric       as revenue_launched,
  coalesce(d.expense_due, 0)::numeric            as expense_due,
  coalesce(l.rental_revenue, 0)::numeric         as rental_revenue,
  coalesce(r.revenue_launched_gross, 0)::numeric as revenue_launched_gross
from meses m
left join receita r on r.clinic_id = m.clinic_id and r.month = m.month
left join despesa d on d.clinic_id = m.clinic_id and d.month = m.month
left join locacao l on l.clinic_id = m.clinic_id and l.month = m.month;
