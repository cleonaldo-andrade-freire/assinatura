import { NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAgentStatus } from "@/lib/remoteSigning/jobs";

export const dynamic = "force-dynamic";

/** Se o PC de casa está online (último contato do agente) — o "/health" visto do celular. */
export async function GET(_req: Request, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await getAgentStatus(createSupabaseAdminClient(), params.clinicId));
}
