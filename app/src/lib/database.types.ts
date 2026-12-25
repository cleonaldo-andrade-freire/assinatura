// Tipos escritos à mão, espelhando supabase/schema.sql. Se o schema mudar, atualize aqui também
// (ou gere automaticamente depois com `supabase gen types typescript`, quando o CLI estiver configurado).

/** Antes era união fechada de 6 valores; agora os planos são dado editável (tabela `plans`) — só o `id`/slug fica fixo aqui. */
export type Plan = string;
export type BillingCycle = "monthly" | "yearly";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled";
export type UserRole = "owner" | "staff";

export interface Clinic {
  id: string;
  name: string;
  slug: string;
  api_key: string;
  plan: Plan;
  pending_plan: Plan | null;
  custom_monthly_price: number | null;
  billing_cycle: BillingCycle;
  asaas_customer_id: string | null;
  asaas_subscription_id: string | null;
  subscription_status: SubscriptionStatus;
  trial_ends_at: string | null;
  past_due_since: string | null;
  whatsapp_number: string | null;
  evolution_base_url: string | null;
  evolution_instance_name: string | null;
  evolution_api_key: string | null;
  notify_phone: string | null;
  logo_url: string | null;
  dentist_name: string | null;
  dentist_cro: string | null;
  dentist_cro_uf: string | null;
  dentist_cpf: string | null;
  dentist_phone: string | null;
  dentist_email: string | null;
  clinic_address: string | null;
  cnpj: string | null;
  psc_access_token?: string | null;
  psc_refresh_token?: string | null;
  psc_certificate_alias?: string | null;
  psc_certificate_pem?: string | null;
  /** Texto do Termo de Adesão ao Meio Eletrônico, configurável pela própria
   * clínica em Configurações (nasce vazio — enquanto vazio, solicitar
   * assinatura de evolução fica bloqueado, ver lib/electronicConsent.ts).
   * Nunca hardcoded no código: cada clínica cola a versão revisada pelo
   * próprio advogado. */
  consent_term_text: string | null;
  consent_term_version: string | null;
  consent_term_updated_at: string | null;
  lead_bot_enabled: boolean;
  /** Módulo de locação da sala por turno (migration 073) — ligado só por SQL, por clínica. */
  room_rental_enabled: boolean;
  /** Chave Pix da clínica (migration 087) — QR Code / copia e cola ao receber. */
  pix_key: string | null;
  pix_receiver_name: string | null;
  pix_city: string | null;
  /** Campanhas de promoção por WhatsApp (migration 076) — ligado só por SQL, por clínica. */
  campaigns_enabled?: boolean;
  /** Portão do ritmo das campanhas: nenhuma mensagem de campanha sai antes disso. */
  campaign_next_send_at?: string | null;
  /** Link "escrever avaliação" do Perfil da Empresa no Google (migration 082). */
  google_review_url?: string | null;
  /** Texto padrão do pedido de avaliação ({nome}, {link}) — migration 083. Nulo = texto do sistema. */
  google_review_message?: string | null;
  lead_bot_trigger_phrase: string | null;
  /** Resposta automática enviada uma única vez quando um lead NOVO abre pelo
   * WhatsApp (texto pré-preenchido do anúncio). Null/vazio = não responde,
   * atendimento segue 100% humano. Ver o webhook da Evolution. */
  lead_bot_greeting: string | null;
  /** Espelha cada mensagem de paciente (lead) como um aviso pro `notify_phone`
   * — útil quando o app da clínica não notifica em segundo plano por causa do
   * vínculo do Evolution. Ver `maybeSendLeadAlert` no webhook. Opt-in. */
  lead_alert_enabled: boolean;
  created_at: string;
}

export interface Profile {
  id: string;
  clinic_id: string;
  email: string;
  role: UserRole;
  name: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface AnamnesisAnswer {
  question: string;
  answer: string;
}

export interface Anamnesis {
  id: string;
  clinic_id: string;
  token: string;
  patient_name: string;
  patient_cpf: string | null;
  patient_phone: string | null;
  answers: AnamnesisAnswer[];
  created_at: string;
  /** Último reenvio manual do link/PDF assinado por WhatsApp — ver migration 051. */
  sent_whatsapp_at: string | null;
  /** Quando o paciente respondeu as perguntas (rascunho ou envio final) — ver migration 078. */
  filled_at: string | null;
  /** Análise por IA gerada depois da assinatura — ver lib/anamnesisAi.ts e migration 084. */
  ai_analysis: AnamnesisAiAnalysis | null;
  ai_analysis_at: string | null;
  /** Última falha da geração (mensagem curta pra tela). */
  ai_analysis_error: string | null;
}

export type AnamnesisAiMedication = "amoxicilina" | "dexametasona" | "tylex";
export type AnamnesisAiMedStatus = "liberado" | "cautela" | "evitar";

export interface AnamnesisAiAnalysis {
  perfil: string;
  alertas: { nivel: "alto" | "atencao"; texto: string }[];
  medicamentos: { medicamento: AnamnesisAiMedication; situacao: AnamnesisAiMedStatus; observacao: string }[];
  sugestoes: string[];
  confirmar: string[];
}

export interface ClinicalChatSource {
  title: string;
  url: string;
}

/** Chat clínico com IA ligado à anamnese — ver lib/clinicalChat.ts e migration 088. */
export interface ClinicalChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: ClinicalChatSource[];
  created_at: string;
}

export interface Signature {
  id: string;
  anamnesis_id: string;
  clinic_id: string;
  signer_name: string;
  signer_cpf: string;
  signed_at_client: string;
  signed_at_server: string;
  ip: string | null;
  user_agent: string | null;
  sha256: string;
  pdf_storage_key: string;
  created_at: string;
  /** Traçado vetorial (pontos + pressão + tempo) — ver migration 052 e
   * SignatureCanvas.tsx. `null` em assinaturas feitas antes dessa migration. */
  stroke_data: Record<string, unknown> | null;
  // Contra-assinatura ICP-Brasil da dentista sobre a anamnese — ver
  // migration 058. Sempre posterior à assinatura do paciente acima.
  dentist_signature_status: "nao_assinada" | "assinada";
  dentist_signed_at: string | null;
  dentist_pdf_storage_key: string | null;
  dentist_pdf_sha256: string | null;
  dentist_content_snapshot: Record<string, unknown> | null;
  dentist_content_hash: string | null;
  // Ver migration 060 — código de validação pública (portal /validar-anamnese),
  // null em assinaturas feitas antes dessa migration.
  verification_code: string | null;
}

export type CertificateStatus = "rascunho" | "aguardando_assinatura" | "assinado" | "falha" | "pendente_assinatura";

export type CertificateKind = "afastamento" | "comparecimento";
export type CertificateShift = "manha" | "tarde" | "noite";

export interface Certificate {
  id: string;
  clinic_id: string;
  token: string;
  patient_name: string;
  patient_cpf: string | null;
  patient_phone: string | null;
  dentist_name: string;
  dentist_cro: string;
  dentist_cro_uf: string;
  cid: string | null;
  hide_cid_on_patient_pdf: boolean;
  reason: string;
  rest_days: number;
  care_date: string;
  starts_on: string;
  /** Ver migration 074 e `lib/certificateKind.ts`. */
  kind: CertificateKind;
  /** Só na declaração de comparecimento. */
  shift: CertificateShift | null;
  status: CertificateStatus;
  signature_provider: string | null;
  signature_provider_doc_id: string | null;
  signature_document_key: string | null;
  signature_sign_url: string | null;
  signature_requested_at: string | null;
  signed_at: string | null;
  signature_error: string | null;
  pdf_storage_key: string | null;
  sha256: string | null;
  sent_whatsapp_at: string | null;
  patient_id: string | null;
  validation_code: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
  created_by: string | null;
  created_at: string;
  /** Preenchido quando o documento foi emitido pela via não assinada
   * digitalmente (mobile, sem ICP-Brasil) — ver migration 050. */
  unsigned_pdf_at: string | null;
}

export interface Patient {
  id: string;
  clinic_id: string;
  name: string;
  cpf: string | null;
  phone: string | null;
  notes: string | null;
  photo_storage_key: string | null;
  birth_date: string | null;
  rg: string | null;
  occupation: string | null;
  address: string | null;
  /** Sexo (F/M), perguntado na anamnese — migration 084. */
  sex: "F" | "M" | null;
  created_at: string;
  updated_at: string;
}

export interface CidCode {
  code: string;
  description: string;
}

export interface CertificateTemplate {
  id: string;
  clinic_id: string;
  name: string;
  reason_template: string;
  rest_days_default: number | null;
  created_at: string;
}

export type PrescriptionStatus = "rascunho" | "aguardando_assinatura" | "assinado" | "falha" | "pendente_assinatura";

/**
 * Autodeclarado pelo dentista, não classificado pelo sistema — não temos uma
 * base de referência confiável pra assumir isso automaticamente (ver
 * `lib/prescriptionControl.ts`). "controlado_especial" é bloqueado na emissão,
 * o sistema não suporta numeração/talão de receituário especial.
 */
export type PrescriptionControlType = "comum" | "antimicrobiano_retencao" | "controlado_especial";

export interface PrescriptionItem {
  drug_name: string;
  dosage: string;
  instructions: string;
  generic_allowed: boolean;
  control_type: PrescriptionControlType;
  dispensed_at?: string | null;
  dispensed_by_crf?: string | null;
  dispensed_by_pharmacy_cnpj?: string | null;
}

/**
 * Solicitação de exame dentro de um receituário — pedido explícito, não
 * previsto no schema original (migration 065 adicionou a coluna). Cada
 * entrada é o nome do exame e uma observação/indicação clínica opcional.
 * Um receituário pode ter só exames, sem nenhum medicamento.
 */
export interface ExamRequest {
  name: string;
  notes?: string;
}

export interface PrescriptionDispensation {
  id: string;
  prescription_id: string;
  clinic_id: string;
  item_index: number;
  drug_name: string;
  pharmacist_crf: string;
  pharmacy_cnpj: string;
  dispensed_at: string;
}

export interface Prescription {
  id: string;
  clinic_id: string;
  token: string;
  patient_name: string;
  patient_cpf: string | null;
  patient_phone: string | null;
  patient_id: string | null;
  dentist_name: string;
  dentist_cro: string;
  dentist_cro_uf: string;
  items: PrescriptionItem[];
  /** Solicitações de exame — coluna adicionada na migration 065. Default `[]`. */
  exam_requests: ExamRequest[];
  notes: string | null;
  status: PrescriptionStatus;
  signature_provider: string | null;
  signature_provider_doc_id: string | null;
  signature_document_key: string | null;
  signature_sign_url: string | null;
  signature_requested_at: string | null;
  signed_at: string | null;
  signature_error: string | null;
  pdf_storage_key: string | null;
  sha256: string | null;
  sent_whatsapp_at: string | null;
  validation_code: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
  created_by: string | null;
  created_at: string;
  /** Preenchido quando o documento foi emitido pela via não assinada
   * digitalmente (mobile, sem ICP-Brasil) — ver migration 050. */
  unsigned_pdf_at: string | null;
}

export interface PrescriptionTemplate {
  id: string;
  clinic_id: string;
  name: string;
  items: PrescriptionItem[];
  /** Exames padrão do modelo — coluna adicionada na migration 065. Default `[]`. */
  exam_requests: ExamRequest[];
  notes_template: string | null;
  created_at: string;
}

export interface Medication {
  id: string;
  name: string;
  presentation: string | null;
  default_dosage: string | null;
}

export type QuestionType = "text" | "yesno";

export interface Question {
  id: string;
  text: string;
  type: QuestionType;
}

export interface QuestionTemplate {
  id: string;
  clinic_id: string;
  name: string;
  questions: Question[];
  created_at: string;
}

export type ConversationStatus = "active" | "completed" | "abandoned";

export interface Conversation {
  id: string;
  clinic_id: string;
  template_id: string;
  patient_name: string;
  patient_phone: string;
  questions: Question[];
  current_index: number;
  answers: AnamnesisAnswer[];
  status: ConversationStatus;
  created_at: string;
  updated_at: string;
}

export interface UsageCharge {
  id: string;
  clinic_id: string;
  anamnesis_id: string;
  asaas_payment_id: string | null;
  amount: number;
  created_at: string;
}

export type AppointmentStatus =
  | "agendado"
  | "confirmado"
  | "em_atendimento"
  | "cancelado_paciente"
  | "cancelado_dentista"
  | "atendido"
  | "faltou";

export interface Appointment {
  id: string;
  clinic_id: string;
  scheduled_at: string;
  duration_minutes: number;
  status: AppointmentStatus;
  urgent: boolean;
  patient_id: string | null;
  patient_name: string;
  patient_phone: string;
  professional_name: string;
  notes: string | null;
  confirm_token: string;
  reminder_24h_sent_at: string | null;
  reminder_final_sent_at: string | null;
  // Data prevista de retorno, marcada na hora do agendamento — não cria uma
  // segunda consulta sozinha, é só um sinal pro dashboard avisar a recepção
  // quando estiver perto. return_notified_at é só informativo ("já mandei
  // lembrete"); quem tira da lista é return_dismissed_at (manual ou
  // automático, quando o paciente é reagendado).
  return_due_date: string | null;
  return_notified_at: string | null;
  return_dismissed_at: string | null;
  // Idem, mas pra lista de "consultas canceladas" do dashboard.
  cancellation_dismissed_at: string | null;
  // Só REGISTRO de um atendimento que já aconteceu (urgência lançada depois):
  // entra como 'atendido', não notifica o paciente e fica fora da constraint
  // de não-sobreposição (ver migration 066).
  backdated: boolean;
  /** Local de atendimento (ver migration 070) — `null` em clínica sem locais cadastrados ou consulta antiga. */
  location_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Endereço onde a clínica atende — ver migration 070 e src/lib/locations.ts. */
export interface ClinicLocation {
  id: string;
  clinic_id: string;
  name: string;
  cep: string | null;
  street: string;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
  city: string;
  state: string;
  maps_url: string | null;
  is_default: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type AppointmentEventType = "created" | "status_changed" | "rescheduled";
export type AppointmentEventActor = "recepcao" | "paciente" | "sistema";

export interface AppointmentEvent {
  id: string;
  appointment_id: string;
  clinic_id: string;
  event_type: AppointmentEventType;
  from_status: AppointmentStatus | null;
  to_status: AppointmentStatus | null;
  actor: AppointmentEventActor;
  meta: Record<string, unknown> | null;
  created_at: string;
}

export type AppointmentMessageTemplateType =
  | "solicitacao"
  | "lembrete_24h"
  | "lembrete_final"
  | "confirmado"
  | "cancelado"
  | "remarcado"
  | "retorno_lembrete"
  | "cancelamento_contato";

export interface AppointmentMessageTemplate {
  id: string;
  clinic_id: string;
  template_type: AppointmentMessageTemplateType;
  body: string;
  created_at: string;
  updated_at: string;
}

export type ProsthesisStage = "pre_laboratorio" | "laboratorio" | "agenda" | "realizado";

export interface ProsthesisOrder {
  id: string;
  clinic_id: string;
  patient_id: string | null;
  patient_name: string;
  patient_phone: string;
  description: string;
  expected_delivery_date: string | null;
  stage: ProsthesisStage;
  stage_since: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ProsthesisOrderEventActor = "recepcao" | "sistema";

export interface ProsthesisOrderEvent {
  id: string;
  prosthesis_order_id: string;
  clinic_id: string;
  from_stage: ProsthesisStage | null;
  to_stage: ProsthesisStage;
  actor: ProsthesisOrderEventActor;
  created_at: string;
}

export interface ProsthesisStageTemplate {
  id: string;
  clinic_id: string;
  stage: ProsthesisStage;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface PlanRecord {
  id: string;
  name: string;
  monthly_price: number;
  monthly_limit: number;
  overage_price: number;
  features: string[];
  display_order: number;
  active: boolean;
  featured: boolean;
  created_at: string;
  updated_at: string;
}

/** "Plano" de tratamento/convênio da clínica (ex.: "Particular", "Unimed Odonto") — não confundir com `Plan` (assinatura do SaaS). */
export interface PriceTable {
  id: string;
  clinic_id: string;
  name: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface PriceTableItem {
  id: string;
  clinic_id: string;
  price_table_id: string;
  specialty: string | null;
  name: string;
  price: number;
  active: boolean;
  favorito: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export type BudgetStatus = "em_aberto" | "aprovado";
export type BudgetDiscountType = "fixed" | "percent";

export interface Budget {
  id: string;
  clinic_id: string;
  patient_id: string | null;
  patient_name: string;
  patient_phone: string;
  description: string;
  responsible_name: string;
  budget_date: string;
  status: BudgetStatus;
  discount_type: BudgetDiscountType;
  discount_value: number;
  installments: number;
  payment_method: string | null;
  down_payment_value: number | null;
  down_payment_method: string | null;
  notes: string | null;
  token: string;
  pdf_storage_key: string | null;
  sha256: string | null;
  sent_whatsapp_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BudgetItem {
  id: string;
  clinic_id: string;
  budget_id: string;
  price_table_item_id: string | null;
  price_table_name: string | null;
  treatment_name: string;
  tooth_region: string | null;
  price: number;
  dentist_name: string;
  selected: boolean;
  display_order: number;
  created_at: string;
}

export type TreatmentStatus = "aberto" | "finalizado";

/** Procedimento do paciente — nasce ao aprovar um orçamento (uma linha por item selecionado), mas vive independente dele depois. */
export interface Treatment {
  id: string;
  clinic_id: string;
  patient_id: string;
  budget_id: string | null;
  budget_item_id: string | null;
  price_table_name: string | null;
  treatment_name: string;
  tooth_region: string | null;
  price: number;
  dentist_name: string;
  status: TreatmentStatus;
  finalized_at: string | null;
  evolution_text: string | null;
  display_order: number;
  /** Parceria (migration 086): parceiro e a parte da clínica em R$ — nulo = 100% da clínica. */
  partner_id: string | null;
  clinic_amount: number | null;
  partner_transfer_done_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Dentista parceiro de outra especialidade (migration 086). */
export interface Partner {
  id: string;
  clinic_id: string;
  name: string;
  specialty: string | null;
  cro: string | null;
  /** Percentual que fica com a clínica por padrão (só pré-preenche). */
  default_clinic_pct: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type DebitStatus = "aberto" | "pago";

/**
 * Conta a receber ligada a um tratamento — tabela separada de `treatments`
 * de propósito: pagamento parcial gera um SEGUNDO débito (não um segundo
 * tratamento clínico). `treatment_id` fica nulo se o tratamento clínico
 * for excluído depois (o registro financeiro sobrevive).
 */
export interface TreatmentDebit {
  id: string;
  clinic_id: string;
  patient_id: string;
  treatment_id: string | null;
  description: string;
  amount: number;
  status: DebitStatus;
  payment_method: string | null;
  paid_at: string | null;
  /** Já gerou um débito-remanescente (pagamento parcial) — bloqueia "Cancelar recebimento". */
  has_split: boolean;
  /** Parte da clínica neste débito (parceria) — nulo = valor integral é da clínica. */
  clinic_amount: number | null;
  partner_id: string | null;
  receipt_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Recibo — agrupa um ou mais débitos já pagos, com PDF gerado sob demanda (mesmo padrão de `Budget`). */
export interface Receipt {
  id: string;
  clinic_id: string;
  patient_id: string;
  patient_name: string;
  patient_phone: string | null;
  total_amount: number;
  declared_ir: boolean;
  token: string;
  pdf_storage_key: string | null;
  sha256: string | null;
  sent_whatsapp_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ExpenseStatus = "pendente" | "pago";
export type ExpenseNature = "fixa" | "variavel";

/** Regra de despesa recorrente — o cron gera uma `Expense` por mês a partir daqui, nunca a despesa em si. */
export interface RecurringExpense {
  id: string;
  clinic_id: string;
  description: string;
  category: string | null;
  nature: ExpenseNature | null;
  amount: number;
  day_of_month: number;
  active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Uma despesa avulsa ou gerada a partir de uma recorrência. */
export interface Expense {
  id: string;
  clinic_id: string;
  recurring_expense_id: string | null;
  description: string;
  category: string | null;
  nature: ExpenseNature | null;
  amount: number;
  due_date: string;
  status: ExpenseStatus;
  payment_method: string | null;
  paid_at: string | null;
  /** Comprovante de pagamento anexado — bucket `expense-receipts`, ver expenseReceiptStorage.ts. */
  receipt_storage_key: string | null;
  receipt_file_name: string | null;
  receipt_content_type: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Um registro de evolução (nota + até 5 imagens) — um tratamento pode ter vários ao longo do tempo. */
/** nao_solicitada → solicitada → assinada | recusada | expirada. Ver migration 052. */
export type EvolutionSignatureStatus = "nao_solicitada" | "solicitada" | "assinada" | "recusada" | "expirada";

export interface TreatmentEvolution {
  id: string;
  clinic_id: string;
  treatment_id: string;
  patient_id: string;
  evolution_date: string;
  text: string;
  image_keys: string[];
  /** Nome original de cada arquivo, na mesma ordem/posição de `image_keys` — a chave no Storage é um token aleatório, não dá pra saber qual foto é qual sem isso. */
  image_names: string[] | null;
  /** Descrição opcional de cada imagem, mesma ordem/posição de `image_keys`. */
  image_descriptions: string[] | null;
  created_at: string;
  // Assinatura eletrônica (módulo de evolução, ver migration 052) — todos
  // opcionais/com default, evoluções criadas antes deste módulo continuam
  // válidas com signature_status = "nao_solicitada".
  signature_token: string | null;
  signature_status: EvolutionSignatureStatus;
  signature_requested_at: string | null;
  signature_token_expires_at: string | null;
  signature_verification_attempts: number;
  signature_blocked_until: string | null;
  signature_refused_at: string | null;
  signature_refused_reason: string | null;
  content_snapshot: Record<string, unknown> | null;
  content_hash: string | null;
  sent_whatsapp_at: string | null;
  // Ver migration 054 — reenvio automático do link expirado (cron 1x/dia).
  signature_followup_count: number;
  // Ver migration 055 — assinatura ICP-Brasil da dentista (documento
  // separado da assinatura de ciência do paciente acima).
  dentist_signature_status: DentistSignatureStatus;
  dentist_signed_at: string | null;
  dentist_pdf_storage_key: string | null;
  dentist_pdf_sha256: string | null;
  // Ver migration 071 — false = finalizado sem marcar "Enviar ao paciente";
  // aí a contra-assinatura não manda a mensagem automática de validação.
  notify_patient: boolean;
  // Ver migration 072 — preenchido = assinatura do paciente dispensada (sai
  // da tela de pendentes e do lembrete automático).
  signature_waived_at: string | null;
}

export type DentistSignatureStatus = "nao_assinada" | "assinada";

// Locação da sala por turno — ver migration 073.
export interface RoomRentalShift {
  id: string;
  clinic_id: string;
  name: string;
  /** "HH:MM:SS" (coluna `time`). */
  start_time: string;
  end_time: string;
  default_amount: number | null;
  active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface RoomTenant {
  id: string;
  clinic_id: string;
  name: string;
  document: string | null;
  cro: string | null;
  cro_uf: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type RoomRentalStatus = "agendada" | "cancelada";

export interface RoomRental {
  id: string;
  clinic_id: string;
  tenant_id: string;
  shift_id: string;
  rental_date: string;
  starts_at: string;
  ends_at: string;
  amount: number;
  notes: string | null;
  status: RoomRentalStatus;
  paid_at: string | null;
  payment_method: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  series_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** Contrato da locação (migration 075). */
  contract_token: string | null;
  contract_snapshot: unknown | null;
  contract_hash: string | null;
  contract_sent_at: string | null;
  contract_signed_at: string | null;
  contract_signature: unknown | null;
}

export interface TreatmentEvolutionSignature {
  id: string;
  treatment_evolution_id: string;
  clinic_id: string;
  signer_name: string;
  signer_cpf: string | null;
  signed_at_client: string;
  signed_at_server: string;
  ip: string | null;
  user_agent: string | null;
  sha256: string;
  pdf_storage_key: string;
  stroke_data: Record<string, unknown> | null;
  verification_code: string;
  created_at: string;
}

export interface ElectronicConsentTerm {
  id: string;
  clinic_id: string;
  patient_id: string;
  term_version: string;
  term_text_hash: string;
  accepted_at: string;
  accept_channel: string;
  phone_e164: string;
  ip: string | null;
  user_agent: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
  created_at: string;
}

export type ConsentTermSignatureStatus = "aguardando_assinatura" | "assinado" | "expirado" | "cancelado";

export interface ConsentTermSignature {
  id: string;
  clinic_id: string;
  patient_id: string;
  token: string;
  status: ConsentTermSignatureStatus;
  expires_at: string | null;
  term_version: string;
  term_text_hash: string;
  sent_whatsapp_at: string | null;
  phone_e164: string | null;
  signer_name: string | null;
  signer_cpf: string | null;
  signed_at_client: string | null;
  signed_at_server: string | null;
  ip: string | null;
  user_agent: string | null;
  stroke_data: Record<string, unknown> | null;
  verification_code: string | null;
  pdf_storage_key: string | null;
  sha256: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentSignatureEvent {
  id: number;
  clinic_id: string;
  document_type: "anamnesis" | "treatment_evolution";
  document_id: string;
  sequence: number;
  event_type: string;
  occurred_at: string;
  actor: "system" | "dentist" | "patient";
  actor_id: string | null;
  payload: Record<string, unknown>;
  ip: string | null;
  user_agent: string | null;
  previous_hash: string | null;
  event_hash: string;
}

/** Imagem solta na galeria do paciente (aba Imagens) — sem vínculo com tratamento/evolução. */
export interface PatientImage {
  id: string;
  clinic_id: string;
  patient_id: string;
  file_name: string;
  storage_key: string;
  content_type: string;
  size_bytes: number;
  description: string | null;
  created_at: string;
}

export type LeadStatus = "bot_active" | "urgent" | "waiting_reply" | "scheduled";

export interface Lead {
  id: string;
  clinic_id: string;
  patient_phone: string;
  patient_name: string | null;
  status: LeadStatus;
  clinical_summary: string | null;
  created_at: string;
  updated_at: string;
  last_alert_at: string | null;
  /** Timestamp da última mensagem da conversa (qualquer papel) — mantido por
   * appendLeadMessage. Ordena a coluna "Aguardando resposta" e alimenta o
   * filtro "sem resposta há +Nd". Migration 067. */
  last_message_at: string | null;
  /** Lead tirado do quadro (agendado antigo ou arquivado à mão) — sai das
   * colunas, mantém o histórico, aparece na lista "Arquivados". Migration 067. */
  archived_at: string | null;
  /** Origem do contato: anúncio (padrão) ou indicação — migration 085. */
  source: LeadSource;
}

export type LeadSource = "trafego_pago" | "indicacao";

export type LeadMessageRole = "patient" | "bot" | "staff";

export interface LeadMessage {
  id: string;
  lead_id: string;
  clinic_id: string;
  role: LeadMessageRole;
  content: string;
  created_at: string;
}

// ---- Campanhas de promoção por WhatsApp (migration 076) ----

export type CampaignAudience = "pacientes" | "leads" | "todos";
export type CampaignStatus = "rascunho" | "enviando" | "pausada" | "concluida" | "cancelada";
export type CampaignMediaType = "image" | "video";

export interface MarketingCampaign {
  id: string;
  clinic_id: string;
  name: string;
  audience: CampaignAudience;
  only_attended: boolean;
  invite_text: string;
  content_text: string;
  media_key: string | null;
  media_type: CampaignMediaType | null;
  media_mime: string | null;
  media_name: string | null;
  status: CampaignStatus;
  pause_reason: string | null;
  consecutive_failures: number;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export type CampaignRecipientStatus = "pending" | "sending" | "sent" | "interested" | "declined" | "replied" | "failed" | "skipped";

export interface MarketingCampaignRecipient {
  id: string;
  campaign_id: string;
  clinic_id: string;
  phone: string;
  name: string | null;
  patient_id: string | null;
  lead_id: string | null;
  status: CampaignRecipientStatus;
  skip_reason: string | null;
  sent_at: string | null;
  replied_at: string | null;
  reply_text: string | null;
  last_outbound_at: string | null;
  /** A clínica já tratou este contato (migration 077). */
  handled_at: string | null;
  created_at: string;
}

/** Pedido de avaliação no Google enviado ao paciente (migration 082). */
export interface ReviewRequest {
  id: string;
  clinic_id: string;
  appointment_id: string | null;
  patient_id: string | null;
  patient_name: string;
  patient_phone: string;
  token: string;
  sent_by: string | null;
  sent_at: string;
  clicked_at: string | null;
}

/** Conexão com o Google Perfil da Empresa (migration 082) — só o servidor lê. */
export interface ClinicGoogleBusiness {
  clinic_id: string;
  refresh_token: string;
  google_email: string | null;
  account_name: string | null;
  location_name: string | null;
  location_title: string | null;
  connected_at: string;
}
