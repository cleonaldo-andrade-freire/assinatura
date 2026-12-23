import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentClinic } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendText } from "@/lib/evolution";
import { pixPayload } from "@/lib/pix";
import { formatMoneyDisplay } from "@/lib/money";

const bodySchema = z.object({
  patient_id: z.string().uuid(),
  amount: z.number().positive(),
});

/**
 * Envia o Pix copia e cola ao paciente pelo WhatsApp da clínica — só quando
 * alguém clica no botão (nada automático). Duas mensagens: o texto e o código
 * sozinho, pra o paciente conseguir copiar com um toque no celular.
 */
export async function POST(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const clinic = await getCurrentClinic();
  if (!clinic || clinic.id !== params.clinicId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!clinic.pix_key) return NextResponse.json({ error: "no_pix", message: "Cadastre a chave Pix em Configurações." }, { status: 400 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { data: patient } = await supabase
    .from("patients")
    .select("name, phone")
    .eq("id", parsed.data.patient_id)
    .eq("clinic_id", clinic.id)
    .maybeSingle();
  if (!patient) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!patient.phone) return NextResponse.json({ error: "no_phone", message: "Paciente sem WhatsApp cadastrado." }, { status: 400 });

  const code = pixPayload({
    key: clinic.pix_key,
    name: clinic.pix_receiver_name || clinic.name,
    city: clinic.pix_city || "",
    amount: parsed.data.amount,
  });
  const firstName = (patient.name ?? "").split(" ")[0];
  const text =
    `Olá${firstName ? `, ${firstName}` : ""}! Segue o Pix de R$ ${formatMoneyDisplay(parsed.data.amount)} — ${clinic.name}.\n\n` +
    `É só copiar o código da próxima mensagem e colar no app do seu banco, em Pix › Copia e cola.`;

  try {
    const ok1 = await sendText(clinic, patient.phone, text);
    const ok2 = ok1 ? await sendText(clinic, patient.phone, code) : false;
    if (!ok1 || !ok2) return NextResponse.json({ error: "send_failed", message: "WhatsApp da clínica não enviou." }, { status: 502 });
  } catch (err) {
    console.error("Falha ao enviar Pix por WhatsApp:", err);
    return NextResponse.json({ error: "send_failed", message: "WhatsApp da clínica não enviou." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
