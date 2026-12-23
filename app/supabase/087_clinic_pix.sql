-- Anamnese SaaS — chave Pix da clínica, pro QR Code / Pix copia e cola na
-- hora de receber o pagamento. Rode uma vez no SQL Editor, depois da 086.
alter table clinics add column if not exists pix_key text;
alter table clinics add column if not exists pix_receiver_name text;
alter table clinics add column if not exists pix_city text;
