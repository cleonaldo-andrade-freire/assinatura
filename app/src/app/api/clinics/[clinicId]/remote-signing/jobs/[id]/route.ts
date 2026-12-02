import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { getRemoteSignJob } from "@/lib/remoteSigning/jobs";

export const dynamic = "force-dynamic";

/** Status do pedido — o celular consulta a cada 2–3 s enquanto espera a aprovação. */
export async function GET(_req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const job = await getRemoteSignJob(params.clinicId, params.id);
  if (!job) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({
    job: {
      id: job.id,
      status: job.status,
      errorMessage: job.error_message,
      finishedAt: job.finished_at,
      // Janela de PIN aberta no PC: o iPhone pede o código e-Token.
      needsCode: job.needs_code,
      // Código já enviado e ainda não buscado pelo PC (o valor nunca volta).
      codePending: !!job.otp_code,
      codeMessage: job.code_message,
    },
  });
}
