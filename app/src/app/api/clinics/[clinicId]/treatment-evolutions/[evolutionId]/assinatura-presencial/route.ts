import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requestEvolutionSignature } from "@/lib/evolutionSignature";
import { isValidCPF } from "@/lib/validation";

const bodySchema = z.object({
  /** CPF do paciente, se ainda não estiver no cadastro (pedido na hora, no app). */
  cpf: z.string().optional(),
  /** Pra onde a página de assinatura oferece "Voltar ao app". */
  return_to: z.string().regex(/^\/m(\/[\w\-/?=&%.]*)?$/).optional(),
});

const ERRORS: Record<string, string> = {
  consent_term_not_configured: "Configure o termo de consentimento em Configurações, pelo computador, antes de coletar assinaturas.",
  dentist_not_configured: "Cadastre o responsável técnico em Configurações antes de coletar assinaturas.",
  patient_no_phone: "O paciente está sem celular no cadastro.",
  patient_no_cpf: "Informe o CPF do paciente.",
  patient_not_found: "Paciente não encontrado.",
  not_found: "Evolução não encontrada.",
};

/**
 * Assinatura PRESENCIAL da evolução: o paciente assina com o dedo no celular
 * da dentista. Mesmo fluxo e mesma trilha de auditoria do link do WhatsApp
 * (identificação por CPF, leitura, assinatura), só que sem enviar mensagem.
 */
export async function POST(req: NextRequest, { params }: { params: { clinicId: string; evolutionId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const supabase = createSupabaseAdminClient();
  const { data: evolution } = await supabase
    .from("treatment_evolutions")
    .select("id, patient_id")
    .eq("id", params.evolutionId)
    .eq("clinic_id", params.clinicId)
    .maybeSingle();
  if (!evolution) return NextResponse.json({ error: "not_found", message: ERRORS.not_found }, { status: 404 });

  // CPF informado na hora: grava SÓ esse campo, e só se o cadastro não tiver.
  const cpfDigits = parsed.data.cpf?.replace(/\D/g, "");
  if (cpfDigits) {
    if (!isValidCPF(cpfDigits)) return NextResponse.json({ error: "invalid_cpf", message: "CPF inválido." }, { status: 400 });
    await supabase
      .from("patients")
      .update({ cpf: cpfDigits, updated_at: new Date().toISOString() })
      .eq("id", evolution.patient_id)
      .eq("clinic_id", params.clinicId)
      .is("cpf", null);
  }

  const result = await requestEvolutionSignature(params.clinicId, params.evolutionId, { sendWhatsApp: false });
  if (!result.ok) {
    return NextResponse.json({ error: result.error, message: ERRORS[result.error] ?? "Não deu pra abrir a assinatura." }, { status: 409 });
  }
  const qs = new URLSearchParams({ token: result.token });
  if (parsed.data.return_to) qs.set("voltar", parsed.data.return_to);
  return NextResponse.json({ url: `/evolucao-assinatura?${qs}` });
}
