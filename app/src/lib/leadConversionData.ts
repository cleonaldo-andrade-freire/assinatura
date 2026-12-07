import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CONVERSION_APPOINTMENT_STATUSES,
  computeLeadConversions,
  type ConversionAppointment,
  type ConversionLead,
  type LeadConversionResult,
} from "@/lib/leadConversion";

/**
 * Conversões da clínica: TODOS os leads × TODO o histórico de agendamentos
 * válidos — o histórico anterior aos leads é o que diz quem já era paciente
 * (esse não conta como conversão). Usado pela tela de leads e pelo export.
 */
export async function loadLeadConversions(supabase: SupabaseClient, clinicId: string): Promise<LeadConversionResult> {
  const allLeads = await fetchAllRows<ConversionLead>((from, to) =>
    supabase
      .from("leads")
      .select("id, patient_phone, created_at")
      .eq("clinic_id", clinicId)
      .order("created_at", { ascending: true })
      .range(from, to)
  );
  const appointments =
    allLeads.length > 0
      ? await fetchAllRows<ConversionAppointment>((from, to) =>
          supabase
            .from("appointments")
            .select("patient_phone, status, scheduled_at, created_at")
            .eq("clinic_id", clinicId)
            .in("status", CONVERSION_APPOINTMENT_STATUSES)
            .order("created_at", { ascending: true })
            .range(from, to)
        )
      : [];
  return computeLeadConversions(allLeads, appointments);
}

/** Valor de `?conv=`: "todas" ou "AAAA-MM"; qualquer outra coisa é null (sem filtro). */
export function parseConversionFilter(value: string | null | undefined): string | null {
  if (value === "todas") return value;
  return value && /^\d{4}-\d{2}$/.test(value) ? value : null;
}

/** O Supabase devolve no máximo 1000 linhas por consulta — pagina até acabar. */
export async function fetchAllRows<T>(
  query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const PAGE = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error || !data) break;
    rows.push(...(data as T[]));
    if (data.length < PAGE) break;
  }
  return rows;
}
