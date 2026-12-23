import { notFound, redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { upsertPatientFromContact } from "@/lib/patients";
import { clinicHasConfiguredConsentTerm } from "@/lib/electronicConsent";
import { brDateOnly } from "@/lib/date";
import { AtendimentoFlow, type CatalogItem } from "@/components/m/AtendimentoFlow";
import type { AnamnesisAiAnalysis, Appointment, PriceTable, PriceTableItem, Treatment, TreatmentDebit } from "@/lib/database.types";
import s from "@/components/m/mobileApp.module.css";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Atendimento no celular, aberto a partir da agenda ("Iniciar atendimento"). */
export default async function MobileAtendimento({ params }: { params: { id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;
  if (!UUID.test(params.id)) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: apptData } = await supabase
    .from("appointments")
    .select("*")
    .eq("id", params.id)
    .eq("clinic_id", clinic.id)
    .maybeSingle();
  if (!apptData) notFound();
  const appointment = apptData as Appointment;

  // Consulta sem cadastro de paciente ligado: liga (ou cria) pelo nome + celular.
  let patientId = appointment.patient_id;
  if (!patientId) {
    patientId = await upsertPatientFromContact(supabase, clinic.id, appointment.patient_name, appointment.patient_phone);
    if (patientId) await supabase.from("appointments").update({ patient_id: patientId }).eq("id", appointment.id).eq("clinic_id", clinic.id);
  }
  if (!patientId) {
    return (
      <main className={s.page}>
        <div className={s.error}>Não foi possível ligar esta consulta a um cadastro de paciente. Confira o celular do paciente na agenda.</div>
        <a href="/m/agenda" className={s.secondary}>
          Voltar à agenda
        </a>
      </main>
    );
  }

  const [patientRes, treatmentsRes, tablesRes, itemsRes] = await Promise.all([
    supabase.from("patients").select("id, name, cpf, phone").eq("id", patientId).eq("clinic_id", clinic.id).maybeSingle(),
    supabase
      .from("treatments")
      .select("*")
      .eq("clinic_id", clinic.id)
      .eq("patient_id", patientId)
      .eq("status", "aberto")
      .order("created_at", { ascending: true }),
    supabase.from("price_tables").select("*").eq("clinic_id", clinic.id).order("name"),
    supabase.from("price_table_items").select("*").eq("clinic_id", clinic.id).eq("active", true).order("name"),
  ]);
  const treatments = (treatmentsRes.data as Treatment[]) ?? [];
  const { data: debitsData } = treatments.length
    ? await supabase
        .from("treatment_debits")
        .select("*")
        .eq("clinic_id", clinic.id)
        .eq("status", "aberto")
        .in(
          "treatment_id",
          treatments.map((t) => t.id)
        )
    : { data: [] };

  const tables = (tablesRes.data as PriceTable[]) ?? [];
  const defaultTable = tables.find((t) => t.is_default) ?? tables[0] ?? null;
  const catalog: CatalogItem[] = ((itemsRes.data as PriceTableItem[]) ?? [])
    .filter((i) => !defaultTable || i.price_table_id === defaultTable.id)
    .sort((a, b) => Number(b.favorito) - Number(a.favorito) || a.name.localeCompare(b.name, "pt-BR"))
    .map((i) => ({ id: i.id, name: i.name, price: Number(i.price), specialty: i.specialty, favorite: i.favorito }));

  const patient = patientRes.data as { id: string; name: string; cpf: string | null; phone: string | null } | null;
  if (!patient) notFound();

  // Última anamnese respondida do paciente (mesma chave da ficha na web: o
  // telefone; o CPF cobre quem mudou de número), pra ler antes de atender.
  const keys = [patient.phone ? `patient_phone.eq."${patient.phone.replace(/"/g, "")}"` : null, patient.cpf ? `patient_cpf.eq."${patient.cpf.replace(/"/g, "")}"` : null].filter(
    Boolean
  );
  const { data: anamnesisData } = keys.length
    ? await supabase
        .from("anamneses")
        .select("id, filled_at, ai_analysis")
        .eq("clinic_id", clinic.id)
        .not("filled_at", "is", null)
        .or(keys.join(","))
        .order("filled_at", { ascending: false })
        .limit(1)
    : { data: [] };
  const lastAnamnesis =
    (anamnesisData?.[0] as { id: string; filled_at: string; ai_analysis: AnamnesisAiAnalysis | null } | undefined) ?? null;

  return (
    <AtendimentoFlow
      clinicId={clinic.id}
      appointmentId={appointment.id}
      today={brDateOnly()}
      patient={patient}
      initialTreatments={treatments}
      initialDebits={(debitsData as TreatmentDebit[]) ?? []}
      catalog={catalog}
      priceTableName={defaultTable?.name ?? null}
      consentConfigured={clinicHasConfiguredConsentTerm(clinic)}
      anamnesis={lastAnamnesis ? { id: lastAnamnesis.id, filledAt: lastAnamnesis.filled_at, analysis: lastAnamnesis.ai_analysis } : null}
    />
  );
}
