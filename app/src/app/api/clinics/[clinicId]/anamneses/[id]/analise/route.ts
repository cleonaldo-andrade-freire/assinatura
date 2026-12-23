import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runAnamnesisAnalysis } from "@/lib/anamnesisAi";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Gera (ou refaz) a análise por IA de uma anamnese — normalmente ela já sai
 * sozinha depois da assinatura; isto cobre falha, anamneses antigas e o botão
 * "Gerar de novo". Só a dona da clínica, como o resto da anamnese no painel.
 */
export async function POST(_req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: anamnesis } = await supabase
    .from("anamneses")
    .select("id, filled_at")
    .eq("id", params.id)
    .eq("clinic_id", params.clinicId)
    .maybeSingle();
  if (!anamnesis) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: signature } = await supabase.from("signatures").select("id").eq("anamnesis_id", anamnesis.id).maybeSingle();
  if (!signature && !anamnesis.filled_at) {
    return NextResponse.json({ error: "not_filled", message: "O paciente ainda não respondeu esta anamnese." }, { status: 400 });
  }

  const result = await runAnamnesisAnalysis(supabase, anamnesis.id);
  if (!result.ok) return NextResponse.json({ error: "ai_failed", message: result.error }, { status: 502 });

  const { data } = await supabase
    .from("anamneses")
    .select("ai_analysis, ai_analysis_at")
    .eq("id", anamnesis.id)
    .single();
  return NextResponse.json({ analysis: data?.ai_analysis ?? null, analyzed_at: data?.ai_analysis_at ?? null });
}
