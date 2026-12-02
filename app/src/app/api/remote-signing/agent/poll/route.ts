import { NextRequest, NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/remoteSigning/agentAuth";
import { pollForAgent } from "@/lib/remoteSigning/jobs";

export const dynamic = "force-dynamic";
// Preparar o PDF (carimbo + placeholder + hash) leva alguns segundos.
export const maxDuration = 60;

/**
 * Consulta periódica do agente do PC de casa (a cada ~10 s): heartbeat +
 * entrega do próximo pedido de assinatura, já com o hash a assinar.
 * Autenticada por HMAC (ver lib/remoteSigning/hmac.ts).
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateAgent(req);
  if ("response" in auth) return auth.response;

  const b = auth.body ?? {};
  const job = await pollForAgent(auth.clinicId, {
    version: String(b.agentVersion ?? "").slice(0, 20),
    certChainPem: typeof b.certChainPem === "string" ? b.certChainPem : "",
    certHolder: String(b.certHolder ?? "").slice(0, 200),
    certNotAfter: typeof b.certNotAfter === "string" && !Number.isNaN(Date.parse(b.certNotAfter)) ? b.certNotAfter : null,
    lastError: typeof b.lastError === "string" ? b.lastError.slice(0, 500) : null,
  });

  if (job) console.log(`[remote-signing] pedido ${job.jobId} entregue ao agente`);
  return NextResponse.json({ job });
}
