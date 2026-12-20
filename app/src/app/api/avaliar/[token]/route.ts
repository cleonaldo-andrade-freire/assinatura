import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidToken } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Registra o clique do paciente no pedido de avaliação e manda para a tela
 * "escrever avaliação" do Google. Chamado pela página /avaliar/<token> (por
 * JavaScript ou pelo botão) — o robô que monta o cartão de prévia do WhatsApp
 * não roda JavaScript, então não conta como clique.
 */
export async function GET(_req: NextRequest, { params }: { params: { token: string } }) {
  const home = process.env.NEXT_PUBLIC_APP_URL || "/";
  if (!isValidToken(params.token)) return NextResponse.redirect(home);

  const supabase = createSupabaseAdminClient();
  const { data: request } = await supabase
    .from("review_requests")
    .select("id, clinic_id, clicked_at")
    .eq("token", params.token)
    .maybeSingle();
  if (!request) return NextResponse.redirect(home);

  const { data: clinic } = await supabase.from("clinics").select("google_review_url").eq("id", request.clinic_id).maybeSingle();
  const target = clinic?.google_review_url as string | null | undefined;

  if (!request.clicked_at) {
    await supabase.from("review_requests").update({ clicked_at: new Date().toISOString() }).eq("id", request.id);
  }

  return NextResponse.redirect(target || home);
}
