import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildAuthUrl, googleBusinessConfigured, signState } from "@/lib/googleBusiness";
import { requireOwner } from "@/lib/googleBusinessServer";

/** Abre o login do Google para conectar o Perfil da Empresa da clínica. */
export async function GET(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const back = new URL("/dashboard/avaliacoes", req.url);
  const clinic = await requireOwner(params.clinicId);
  if (!clinic) return NextResponse.redirect(new URL("/dashboard", req.url));
  if (!googleBusinessConfigured()) {
    back.searchParams.set("google", "nao_configurado");
    return NextResponse.redirect(back);
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));

  return NextResponse.redirect(buildAuthUrl(signState(clinic.id, user.id)));
}
