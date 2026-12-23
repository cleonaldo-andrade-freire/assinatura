import { NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clinicShare } from "@/lib/partnerShare";
import { brPhoneVariants, toE164BR } from "@/lib/validation";

/**
 * Quanto um lead convertido rendeu: os débitos do paciente daquele telefone —
 * pagos (com data, tratamento e valor, no formato do extrato de receitas do
 * dashboard) e o total ainda em aberto. Como conversão é o PRIMEIRO
 * agendamento da vida do telefone, todo o faturamento do paciente veio dela.
 * Só a dona da clínica (financeiro).
 */
export async function GET(_req: Request, { params }: { params: { clinicId: string; id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const clinicId = auth.clinic.id;
  const supabase = await createSupabaseServerClient();

  const { data: lead } = await supabase
    .from("leads")
    .select("id, patient_phone, patient_name")
    .eq("id", params.id)
    .eq("clinic_id", clinicId)
    .maybeSingle();
  if (!lead) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // Paciente pelo telefone (com e sem o 9º dígito); o agendamento também
  // liga telefone → paciente, pra quem foi cadastrado com o número escrito diferente.
  const variants = brPhoneVariants(toE164BR(lead.patient_phone as string));
  const [patientsRes, apptsRes] = await Promise.all([
    supabase.from("patients").select("id, name").eq("clinic_id", clinicId).in("phone", variants),
    supabase.from("appointments").select("patient_id").eq("clinic_id", clinicId).in("patient_phone", variants).not("patient_id", "is", null),
  ]);
  const patientIds = [
    ...new Set([
      ...(patientsRes.data ?? []).map((p) => p.id as string),
      ...(apptsRes.data ?? []).map((a) => a.patient_id as string),
    ]),
  ];
  const patientName = (patientsRes.data?.[0]?.name as string | undefined) ?? (lead.patient_name as string | null) ?? "Paciente";

  if (patientIds.length === 0) {
    return NextResponse.json({ patientName, entries: [], openTotal: 0, openCount: 0 });
  }

  const { data: debits } = await supabase
    .from("treatment_debits")
    .select("id, description, amount, clinic_amount, status, paid_at, payment_method")
    .eq("clinic_id", clinicId)
    .in("patient_id", patientIds);

  const rows = debits ?? [];
  const paid = rows.filter((d) => d.status === "pago" && d.paid_at);
  const open = rows.filter((d) => d.status === "aberto");

  return NextResponse.json({
    patientName,
    entries: paid.map((d) => ({
      id: d.id,
      date: d.paid_at,
      description: (d.description as string) || "Tratamento",
      detail: patientName,
      paymentMethod: d.payment_method ?? null,
      // Parceria: o que o lead gerou pra clínica é só a parte dela.
      amount: clinicShare(d),
    })),
    openTotal: open.reduce((s, d) => s + Number(d.amount), 0),
    openCount: open.length,
  });
}
