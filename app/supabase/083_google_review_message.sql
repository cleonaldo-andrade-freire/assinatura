-- Texto padrão do pedido de avaliação no Google, editável por clínica no menu
-- Avaliações. Marcadores: {nome} (primeiro nome do paciente) e {link}. Nulo =
-- texto sugerido pelo sistema.
alter table clinics add column if not exists google_review_message text;
