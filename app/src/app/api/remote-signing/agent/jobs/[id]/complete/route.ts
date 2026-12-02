import { NextRequest, NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/remoteSigning/agentAuth";
import { completeForAgent } from "@/lib/remoteSigning/jobs";

export const dynamic = "force-dynamic";
// Montar o PAdES final e salvar o PDF no Storage.
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O agente devolve a assinatura RSA (ou o motivo da falha) de um pedido. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authenticateAgent(req);
  if ("response" in auth) return auth.response;
  if (!UUID.test(params.id)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const b = auth.body ?? {};
  const result =
    typeof b.signatureBase64 === "string" && b.signatureBase64.length > 0
      ? ({ ok: true, signatureBase64: b.signatureBase64 } as const)
      : ({
          ok: false,
          kind: b.errorKind === "recusado" || b.errorKind === "expirado" ? b.errorKind : "erro",
          message: String(b.errorMessage ?? "").slice(0, 500),
        } as const);

  const job = await completeForAgent(auth.clinicId, params.id, result);
  if (!job) return NextResponse.json({ error: "not_found" }, { status: 404 });

  console.log(`[remote-signing] pedido ${job.id} terminou: ${job.status}`);
  return NextResponse.json({ status: job.status });
}
