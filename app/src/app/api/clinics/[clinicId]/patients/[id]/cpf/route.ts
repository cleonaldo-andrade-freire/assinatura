import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidCPF } from "@/lib/validation";

/**
 * Grava SÓ o CPF do paciente, e só se o cadastro ainda não tiver (o PATCH do
 * paciente regrava todos os campos — inadequado pra completar um dado na
 * hora do atendimento pelo celular).
 */
export async function PATCH(req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const digits = typeof body?.cpf === "string" ? body.cpf.replace(/\D/g, "") : "";
  if (!isValidCPF(digits)) return NextResponse.json({ error: "invalid_cpf", message: "CPF inválido." }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("patients")
    .update({ cpf: digits, updated_at: new Date().toISOString() })
    .eq("id", params.id)
    .eq("clinic_id", params.clinicId)
    .is("cpf", null);
  if (error) return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
