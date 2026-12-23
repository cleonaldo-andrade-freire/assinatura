-- Análise da anamnese por IA, gerada logo depois da assinatura do paciente:
-- resumo do perfil (sexo, idade, queixa, respostas) e observações sobre os
-- medicamentos mais usados na clínica (amoxicilina, dexametasona, Tylex).
-- Apoio à decisão da dentista, nunca substitui a avaliação clínica.
alter table anamneses add column if not exists ai_analysis jsonb;
alter table anamneses add column if not exists ai_analysis_at timestamptz;
-- Última falha da geração (mensagem curta), pra tela oferecer "tentar de novo".
alter table anamneses add column if not exists ai_analysis_error text;

-- Sexo do paciente (F/M), perguntado na identificação da anamnese — entra na
-- análise (ex.: gestação/amamentação muda a conduta medicamentosa).
alter table patients add column if not exists sex text check (sex in ('F', 'M'));
