import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { RemoteSigningError, createRemoteSignJob } from "@/lib/remoteSigning/jobs";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  documentType: z.enum(["prescription", "certificate", "evolution"]),
  documentId: z.string().uuid(),
});

const ERROR_STATUS: Record<RemoteSigningError["code"], number> = {
  not_found: 404,
  not_signable: 409,
  agent_offline: 409,
  not_configured: 409,
  provider_not_supported: 409,
};

/** "Assinar pelo PC de casa": cria o pedido que o agente vai buscar. Só owner. */
export async function POST(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  try {
    const job = await createRemoteSignJob(params.clinicId, parsed.data.documentType, parsed.data.documentId, user?.id ?? null);
    return NextResponse.json({ job: { id: job.id, status: job.status } });
  } catch (err) {
    if (err instanceof RemoteSigningError) {
      return NextResponse.json({ error: err.code, message: err.message }, { status: ERROR_STATUS[err.code] });
    }
    console.error("[remote-signing] falha ao criar pedido:", err);
    return NextResponse.json({ error: "internal", message: "Não foi possível pedir a assinatura." }, { status: 500 });
  }
}
