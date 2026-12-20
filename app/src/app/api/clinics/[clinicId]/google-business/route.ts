import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { revokeToken } from "@/lib/googleBusiness";
import { getConnection, requireOwner } from "@/lib/googleBusinessServer";

/** Desconecta a conta Google (revoga o acesso no Google e apaga o token). */
export async function DELETE(_req: NextRequest, { params }: { params: { clinicId: string } }) {
  if (!(await requireOwner(params.clinicId))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const connection = await getConnection(params.clinicId);
  if (connection) await revokeToken(connection.refresh_token);
  const supabase = createSupabaseAdminClient();
  await supabase.from("clinic_google_business").delete().eq("clinic_id", params.clinicId);
  return NextResponse.json({ ok: true });
}
