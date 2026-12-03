import { brPhoneVariants } from "@/lib/validation";

/**
 * Conversão de lead = o PRIMEIRO agendamento da vida do telefone na clínica
 * nasceu DEPOIS do primeiro contato pelo WhatsApp (não importa se foi o bot ou
 * a recepção que marcou). Calculado na leitura, cruzando leads × appointments
 * pelo telefone — sem coluna nova.
 *
 * Quem já tinha agendamento antes de virar lead já era paciente: esse lead (e
 * todo contato seguinte do mesmo número) não é conversão. Cada telefone
 * converte no máximo uma vez, e a data da conversão é a do primeiro
 * agendamento — é ela que define o mês.
 *
 *  - "atendido": o primeiro agendamento foi atendido/está em atendimento;
 *  - "agendado": o primeiro agendamento ainda vai acontecer (agendado/confirmado);
 *  - "agendou": o primeiro agendamento já passou sem ninguém marcar
 *    atendido/faltou (provavelmente veio, mas a agenda não foi atualizada).
 * Cancelado e faltou não contam como agendamento (nem como "já era paciente").
 */
export type LeadConversionKind = "atendido" | "agendado" | "agendou";

export interface LeadConversion {
  kind: LeadConversionKind;
  /** scheduled_at do primeiro agendamento do paciente. */
  appointmentAt: string;
  /** "AAAA-MM" do primeiro agendamento, no fuso de São Paulo. */
  month: string;
}

export interface ConversionLead {
  id: string;
  patient_phone: string;
  created_at: string;
}

export interface ConversionAppointment {
  patient_phone: string;
  status: string;
  scheduled_at: string;
  created_at: string;
}

export interface LeadConversionResult {
  conversions: Map<string, LeadConversion>;
  /** Telefones que chegaram como lead sem nunca ter tido agendamento antes —
   * a base da taxa de conversão (paciente antigo que volta não entra). */
  newContacts: number;
}

export const LEAD_CONVERSION_LABEL: Record<LeadConversionKind, string> = {
  atendido: "Atendido",
  agendado: "Agendado",
  agendou: "Agendou",
};

const ATTENDED = new Set(["atendido", "em_atendimento"]);
const ACTIVE = new Set(["agendado", "confirmado"]);
/** Status que contam como agendamento de verdade — usado também no filtro da query. */
export const CONVERSION_APPOINTMENT_STATUSES = [...ATTENDED, ...ACTIVE];

/** Chave única por telefone: com DDI 55 e com o 9º dígito (a variante mais longa). */
export function phoneKey(phone: string): string {
  let d = phone.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return brPhoneVariants(d).reduce((a, b) => (b.length > a.length ? b : a));
}

const MONTH_FMT = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** "AAAA-MM" de um instante, no fuso de São Paulo. */
export function conversionMonthKey(iso: string): string {
  return MONTH_FMT.format(new Date(iso)).slice(0, 7);
}

/** "novembro de 2026" a partir de "2026-11". */
export function conversionMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 15))
  );
}

/**
 * `appointments` precisa trazer o HISTÓRICO todo da clínica (não só depois do
 * primeiro lead) — é ele que diz quem já era paciente.
 */
export function computeLeadConversions(
  leads: ConversionLead[],
  appointments: ConversionAppointment[],
  now: Date = new Date()
): LeadConversionResult {
  // Primeiro agendamento válido de cada telefone (o que tem a data mais cedo).
  const firstAppt = new Map<string, ConversionAppointment>();
  for (const appt of appointments) {
    if (!ATTENDED.has(appt.status) && !ACTIVE.has(appt.status)) continue;
    const key = phoneKey(appt.patient_phone);
    const cur = firstAppt.get(key);
    if (!cur || appt.scheduled_at < cur.scheduled_at) firstAppt.set(key, appt);
  }

  const leadsByPhone = new Map<string, ConversionLead[]>();
  for (const l of leads) {
    const key = phoneKey(l.patient_phone);
    const list = leadsByPhone.get(key) ?? [];
    list.push(l);
    leadsByPhone.set(key, list);
  }

  const conversions = new Map<string, LeadConversion>();
  let newContacts = 0;
  for (const [key, list] of leadsByPhone) {
    list.sort((a, b) => a.created_at.localeCompare(b.created_at));
    const first = firstAppt.get(key);
    const firstLeadAt = new Date(list[0].created_at).getTime();

    // Já era paciente quando chamou pela primeira vez: nunca é conversão.
    if (first && new Date(first.created_at).getTime() < firstLeadAt) continue;
    newContacts++;
    if (!first) continue;

    // O lead dono é o último contato antes de marcar o primeiro agendamento.
    const apptCreated = new Date(first.created_at).getTime();
    let owner = list[0];
    for (const l of list) {
      if (new Date(l.created_at).getTime() <= apptCreated) owner = l;
      else break;
    }

    const kind: LeadConversionKind = ATTENDED.has(first.status)
      ? "atendido"
      : new Date(first.scheduled_at) > now
        ? "agendado"
        : "agendou";
    conversions.set(owner.id, {
      kind,
      appointmentAt: first.scheduled_at,
      month: conversionMonthKey(first.scheduled_at),
    });
  }
  return { conversions, newContacts };
}
