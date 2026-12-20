import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentClinic } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendText } from "@/lib/evolution";
import { defaultReviewMessage, fillReviewMessage } from "@/lib/googleReviews";
import type { Appointment } from "@/lib/database.types";

const bodySchema = z.object({
  message: z.string().trim().min(1).max(1000),
});

async function loadAppointment(clinicId: string, id: string): Promise<Appointment | null> {
  const supabase = createSupabaseAdminClient();
  const { data } = await supabase.from("appointments").select("*").eq("id", id).eq("clinic_id", clinicId).maybeSingle();
  return (data as Appointment | null) ?? null;
}

/** Último pedido de avaliação ao mesmo paciente (pelo cadastro ou, sem cadastro, pelo telefone). */
async function lastRequestAt(clinicId: string, a: Appointment): Promise<string | null> {
  const supabase = createSupabaseAdminClient();
  let query = supabase.from("review_requests").select("sent_at").eq("clinic_id", clinicId);
  query = a.patient_id ? query.eq("patient_id", a.patient_id) : query.eq("patient_phone", a.patient_phone);
  const { data } = await query.order("sent_at", { ascending: false }).limit(1).maybeSingle();
  return (data?.sent_at as string | undefined) ?? null;
}

/** Texto sugerido + se a clínica já tem o link do Google + quando esse paciente já recebeu o pedido. */
export async function GET(_req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const clinic = await getCurrentClinic();
  if (!clinic || clinic.id !== params.clinicId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const a = await loadAppointment(clinic.id, params.id);
  if (!a) return NextResponse.json({ error: "not_found" }, { status: 404 });

  return NextResponse.json({
    configured: !!clinic.google_review_url,
    defaultMessage: defaultReviewMessage(a.patient_name, clinic.name, clinic.google_review_message),
    lastRequestedAt: await lastRequestAt(clinic.id, a),
  });
}

/**
 * Envia o pedido de avaliação no Google pelo WhatsApp da clínica. Sempre por
 * clique de alguém da clínica, um paciente por vez — nunca automático (risco
 * de bloqueio do número). O link é nosso (/avaliar/<token>): tem cartão de
 * prévia (clicável no iPhone), registra o clique e leva para o Google.
 */
export async function POST(req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const clinic = await getCurrentClinic();
  if (!clinic || clinic.id !== params.clinicId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!clinic.google_review_url) {
    return NextResponse.json({ error: "not_configured" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body", details: parsed.error.flatten() }, { status: 400 });
  }

  const a = await loadAppointment(clinic.id, params.id);
  if (!a) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!a.patient_phone) return NextResponse.json({ error: "no_phone" }, { status: 400 });

  const serverClient = await createSupabaseServerClient();
  const {
    data: { user },
  } = await serverClient.auth.getUser();

  const supabase = createSupabaseAdminClient();
  const { data: request, error } = await supabase
    .from("review_requests")
    .insert({
      clinic_id: clinic.id,
      appointment_id: a.id,
      patient_id: a.patient_id,
      patient_name: a.patient_name,
      patient_phone: a.patient_phone,
      sent_by: user?.id ?? null,
    })
    .select("id, token")
    .single();
  if (error || !request) {
    console.error("Falha ao registrar pedido de avaliação:", error);
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  const link = `${process.env.NEXT_PUBLIC_APP_URL}/avaliar/${request.token}`;
  const sent = await sendText(clinic, a.patient_phone, fillReviewMessage(parsed.data.message, link));
  if (!sent) {
    // Não fica registrado como "pedido" o que não saiu.
    await supabase.from("review_requests").delete().eq("id", request.id);
    return NextResponse.json({ error: "send_failed" }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
