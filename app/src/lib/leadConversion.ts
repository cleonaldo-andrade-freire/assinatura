import { brPhoneVariants } from "@/lib/validation";

/**
 * Conversão de lead = o telefone do lead ganhou um agendamento na agenda
 * DEPOIS que o lead entrou (não importa se foi o bot ou a recepção que marcou).
 * Calculado na leitura, cruzando leads × appointments pelo telefone — sem
 * coluna nova: o status do lead só vira 'scheduled' quando o bot agenda, então
 * ele não serve pra medir quem agendou pela recepção.
 *
 *  - "atendido": algum agendamento atendido/em atendimento;
 *  - "agendado": agendamento futuro ainda de pé (agendado/confirmado);
 *  - "agendou": agendamento já passou sem ninguém marcar atendido/faltou
 *    (provavelmente veio, mas a agenda não foi atualizada).
 * Cancelado e faltou não contam como conversão.
 */
export type LeadConversionKind = "atendido" | "agendado" | "agendou";

export interface LeadConversion {
  kind: LeadConversionKind;
  /** scheduled_at do agendamento que define o selo. */
  appointmentAt: string;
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

export const LEAD_CONVERSION_LABEL: Record<LeadConversionKind, string> = {
  atendido: "Atendido",
  agendado: "Agendado",
  agendou: "Agendou",
};

const ATTENDED = new Set(["atendido", "em_atendimento"]);
const ACTIVE = new Set(["agendado", "confirmado"]);

/** Chave única por telefone: com DDI 55 e com o 9º dígito (a variante mais longa). */
export function phoneKey(phone: string): string {
  let d = phone.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return brPhoneVariants(d).reduce((a, b) => (b.length > a.length ? b : a));
}

const RANK: Record<LeadConversionKind, number> = { atendido: 3, agendado: 2, agendou: 1 };

/**
 * Cada agendamento é atribuído a UM lead só: o mais recente do mesmo telefone
 * criado antes dele (o mesmo número pode ter vários leads ao longo do tempo).
 */
export function computeLeadConversions(
  leads: ConversionLead[],
  appointments: ConversionAppointment[],
  now: Date = new Date()
): Map<string, LeadConversion> {
  const leadsByPhone = new Map<string, ConversionLead[]>();
  for (const l of leads) {
    const key = phoneKey(l.patient_phone);
    const list = leadsByPhone.get(key) ?? [];
    list.push(l);
    leadsByPhone.set(key, list);
  }
  for (const list of leadsByPhone.values()) list.sort((a, b) => a.created_at.localeCompare(b.created_at));

  const result = new Map<string, LeadConversion>();
  for (const appt of appointments) {
    let kind: LeadConversionKind | null = null;
    if (ATTENDED.has(appt.status)) kind = "atendido";
    else if (ACTIVE.has(appt.status)) kind = new Date(appt.scheduled_at) > now ? "agendado" : "agendou";
    if (!kind) continue;

    const candidates = leadsByPhone.get(phoneKey(appt.patient_phone));
    if (!candidates) continue;
    const apptCreated = new Date(appt.created_at).getTime();
    let owner: ConversionLead | null = null;
    for (const l of candidates) {
      if (new Date(l.created_at).getTime() <= apptCreated) owner = l;
      else break;
    }
    if (!owner) continue;

    const current = result.get(owner.id);
    const better =
      !current ||
      RANK[kind] > RANK[current.kind] ||
      // Mesmo tipo: atendido/agendou mostra o mais recente; agendado, o próximo.
      (RANK[kind] === RANK[current.kind] &&
        (kind === "agendado"
          ? appt.scheduled_at < current.appointmentAt
          : appt.scheduled_at > current.appointmentAt));
    if (better) result.set(owner.id, { kind, appointmentAt: appt.scheduled_at });
  }
  return result;
}
