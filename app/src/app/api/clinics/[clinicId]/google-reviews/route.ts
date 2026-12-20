import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidGoogleReviewUrl } from "@/lib/googleReviews";

const bodySchema = z.object({
  google_review_url: z.string().trim().max(500).nullable(),
  google_review_message: z.string().trim().max(1000).nullable().optional(),
});

/** Salva o link "escrever avaliação" do Perfil da Empresa e o texto padrão do pedido (só owner). */
export async function PATCH(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const url = parsed.data.google_review_url || null;
  if (url && !isValidGoogleReviewUrl(url)) {
    return NextResponse.json({ error: "invalid_url", message: "Use o link do Google (começa com https://g.page/ ou https://search.google.com/)." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("clinics").update({
    google_review_url: url,
    ...(parsed.data.google_review_message !== undefined ? { google_review_message: parsed.data.google_review_message || null } : {}),
  }).eq("id", params.clinicId);
  if (error) return NextResponse.json({ error: "db_error" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
