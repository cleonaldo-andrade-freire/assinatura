import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { normalizeOtpCode, submitOtpCode } from "@/lib/remoteSigning/jobs";

export const dynamic = "force-dynamic";

/** O iPhone envia o código e-Token do app Certisign pro PC de casa usar. Só owner. */
export async function POST(req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === "string" ? normalizeOtpCode(body.code) : null;
  if (!code) return NextResponse.json({ error: "invalid_code", message: "Digite só os números do código e-Token." }, { status: 400 });

  const ok = await submitOtpCode(params.clinicId, params.id, code);
  if (!ok) return NextResponse.json({ error: "not_waiting", message: "Este pedido não está mais esperando o código." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
