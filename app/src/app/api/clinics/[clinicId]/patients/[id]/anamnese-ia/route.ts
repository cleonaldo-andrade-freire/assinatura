import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Análise por IA da anamnese mais recente do paciente (assinada, ou só
 * respondida) — usada no "Novo receituário" pra mostrar os selos de
 * Amoxicilina/Dexametasona/Tylex na hora de prescrever. A anamnese se liga ao
 * paciente pelo telefone (mesma regra da ficha do paciente).
 */
export async function GET(_req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Anamnese no painel é só da dona da clínica.
  if (auth.role !== "owner") return NextResponse.json({ analysis: null });

  const supabase = createSupabaseAdminClient();
  const { data: patient } = await supabase
    .from("patients")
    .select("phone")
    .eq("id", params.id)
    .eq("clinic_id", params.clinicId)
    .maybeSingle();
  if (!patient?.phone) return NextResponse.json({ analysis: null });

  const { data: recent } = await supabase
    .from("anamneses")
    .select("id, filled_at, ai_analysis, ai_analysis_at")
    .eq("clinic_id", params.clinicId)
    .eq("patient_phone", patient.phone)
    .order("created_at", { ascending: false })
    .limit(5);
  const list = recent ?? [];
  if (list.length === 0) return NextResponse.json({ analysis: null });

  const { data: sigs } = await supabase
    .from("signatures")
    .select("anamnesis_id")
    .in("anamnesis_id", list.map((a) => a.id));
  const signed = new Set((sigs ?? []).map((s) => s.anamnesis_id as string));
  const pick = list.find((a) => signed.has(a.id)) ?? list.find((a) => a.filled_at);
  if (!pick) return NextResponse.json({ analysis: null });

  return NextResponse.json({
    anamnesis_id: pick.id,
    analysis: pick.ai_analysis ?? null,
    analyzed_at: pick.ai_analysis_at ?? null,
  });
}
