-- Origem do lead: veio do tráfego pago (padrão — a maioria chega pelos
-- anúncios) ou de indicação. Marcado à mão pela equipe no quadro de leads.
alter table leads add column if not exists source text not null default 'trafego_pago'
  check (source in ('trafego_pago', 'indicacao'));
