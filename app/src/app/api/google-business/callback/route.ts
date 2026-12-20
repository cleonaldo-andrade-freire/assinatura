import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { exchangeCode, listLocations, verifyState, GoogleBusinessError } from "@/lib/googleBusiness";
import { requireOwner } from "@/lib/googleBusinessServer";

/**
 * Volta do login do Google. Guarda o refresh token e, se a conta tiver um
 * único perfil de empresa, já deixa ele escolhido; com vários, a tela de
 * Avaliações pede para escolher.
 */
export async function GET(req: NextRequest) {
  const back = new URL("/dashboard/avaliacoes", req.url);
  const fail = (reason: string) => {
    back.searchParams.set("google", reason);
    return NextResponse.redirect(back);
  };

  const code = req.nextUrl.searchParams.get("code");
  const state = verifyState(req.nextUrl.searchParams.get("state") ?? "");
  if (req.nextUrl.searchParams.get("error")) return fail("cancelado");
  if (!code || !state) return fail("erro");

  // Quem voltou do Google tem que ser o mesmo owner que começou a conexão.
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.id !== state.userId || !(await requireOwner(state.clinicId))) return fail("erro");

  try {
    const { refreshToken, accessToken, email } = await exchangeCode(code);
    if (!refreshToken) return fail("sem_refresh");

    let account: string | null = null;
    let location: string | null = null;
    let title: string | null = null;
    try {
      const locations = await listLocations(accessToken);
      if (locations.length === 1) {
        account = locations[0].accountName;
        location = locations[0].locationName;
        title = locations[0].title;
      }
    } catch (err) {
      // Conecta mesmo assim: a tela mostra o motivo (ex.: API ainda não liberada).
      console.error("Google Business: falha ao listar perfis após conectar:", err);
    }

    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("clinic_google_business").upsert({
      clinic_id: state.clinicId,
      refresh_token: refreshToken,
      google_email: email,
      account_name: account,
      location_name: location,
      location_title: title,
      connected_at: new Date().toISOString(),
    });
    if (error) {
      console.error("Google Business: falha ao salvar conexão:", error);
      return fail("erro");
    }
    return fail("conectado");
  } catch (err) {
    console.error("Google Business: falha no callback:", err);
    return fail(err instanceof GoogleBusinessError && err.accessNotGranted ? "sem_acesso" : "erro");
  }
}
