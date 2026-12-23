import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizePixKey } from "@/lib/pix";

/** Chave Pix da clínica — lida na hora de receber (QR Code / copia e cola). */
export async function GET(_req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const c = auth.clinic;
  if (!c.pix_key) return NextResponse.json({ pix: null });
  return NextResponse.json({
    pix: { key: c.pix_key, name: c.pix_receiver_name || c.name, city: c.pix_city || "" },
  });
}

const bodySchema = z.object({
  type: z.enum(["cpf_cnpj", "celular", "email", "aleatoria"]),
  key: z.string(),
  receiver_name: z.string().trim().max(60),
  city: z.string().trim().max(60),
});

export async function PATCH(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const supabase = createSupabaseAdminClient();
  // Chave vazia = remover o Pix.
  if (!parsed.data.key.trim()) {
    await supabase.from("clinics").update({ pix_key: null, pix_receiver_name: null, pix_city: null }).eq("id", params.clinicId);
    return NextResponse.json({ pix: null });
  }
  const key = normalizePixKey(parsed.data.type, parsed.data.key);
  if (!key) return NextResponse.json({ error: "invalid_key", message: "Chave Pix inválida para o tipo escolhido." }, { status: 400 });
  if (!parsed.data.receiver_name || !parsed.data.city) {
    return NextResponse.json({ error: "missing", message: "Informe o nome do recebedor e a cidade." }, { status: 400 });
  }
  const { error } = await supabase
    .from("clinics")
    .update({ pix_key: key, pix_receiver_name: parsed.data.receiver_name, pix_city: parsed.data.city })
    .eq("id", params.clinicId);
  if (error) return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  return NextResponse.json({ pix: { key, name: parsed.data.receiver_name, city: parsed.data.city } });
}
