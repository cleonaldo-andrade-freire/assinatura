import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { brDateOnly } from "@/lib/date";
import { EmitFlow, type ChosenPatient, type DocKind, type TodayPatient } from "@/components/m/EmitFlow";
import type { CertificateTemplate, PrescriptionTemplate, QuestionTemplate } from "@/lib/database.types";

export const dynamic = "force-dynamic";

const KINDS: DocKind[] = ["agendamento", "atestado", "receituario", "anamnese"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function MobileEmit({
  searchParams,
}: {
  searchParams: { tipo?: string; agendamento?: string; quando?: string };
}) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;

  const supabase = await createSupabaseServerClient();
  const today = brDateOnly();
  const [certTemplates, rxTemplates, questionTemplates, appointments] = await Promise.all([
    supabase.from("certificate_templates").select("*").eq("clinic_id", clinic.id).order("name"),
    supabase.from("prescription_templates").select("*").eq("clinic_id", clinic.id).order("name"),
    supabase.from("question_templates").select("*").eq("clinic_id", clinic.id).order("created_at", { ascending: false }),
    // Quem foi atendido hoje é quem mais provavelmente precisa de atestado/receita agora.
    supabase
      .from("appointments")
      .select("patient_id, patient_name, patient_phone, scheduled_at, status")
      .eq("clinic_id", clinic.id)
      .gte("scheduled_at", `${today}T00:00:00-03:00`)
      .lte("scheduled_at", `${today}T23:59:59-03:00`)
      .not("status", "in", "(cancelado_paciente,cancelado_dentista)")
      .order("scheduled_at", { ascending: true }),
  ]);

  const seen = new Set<string>();
  const todayPatients: TodayPatient[] = [];
  for (const a of appointments.data ?? []) {
    const key = a.patient_id ?? a.patient_name;
    if (seen.has(key)) continue;
    seen.add(key);
    todayPatients.push({
      id: a.patient_id,
      name: a.patient_name,
      phone: a.patient_phone,
      time: new Date(a.scheduled_at).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }),
    });
  }

  const initialKind = KINDS.includes(searchParams.tipo as DocKind) ? (searchParams.tipo as DocKind) : null;

  // Vindo da agenda: o paciente da consulta já entra escolhido.
  let initialPatient: ChosenPatient | null = null;
  if (initialKind && searchParams.agendamento && UUID.test(searchParams.agendamento)) {
    const { data: appt } = await supabase
      .from("appointments")
      .select("patient_id, patient_name, patient_phone")
      .eq("id", searchParams.agendamento)
      .eq("clinic_id", clinic.id)
      .maybeSingle();
    if (appt) initialPatient = { id: appt.patient_id, name: appt.patient_name, phone: appt.patient_phone };
  }
  // Tocou num horário livre da agenda: o horário já vem escolhido (se ainda não passou).
  const quando = searchParams.quando && !Number.isNaN(Date.parse(searchParams.quando)) ? searchParams.quando : null;
  const initialWhen = quando && new Date(quando).getTime() > Date.now() ? new Date(quando).toISOString() : null;

  return (
    <EmitFlow
      clinicId={clinic.id}
      initialKind={initialKind}
      initialPatient={initialPatient}
      initialWhen={initialWhen}
      professionalName={clinic.dentist_name || clinic.name}
      today={today}
      todayPatients={todayPatients}
      certificateTemplates={(certTemplates.data as CertificateTemplate[]) ?? []}
      prescriptionTemplates={(rxTemplates.data as PrescriptionTemplate[]) ?? []}
      questionTemplates={(questionTemplates.data as QuestionTemplate[]) ?? []}
    />
  );
}
