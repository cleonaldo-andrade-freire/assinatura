import { NextRequest, NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/remoteSigning/agentAuth";
import { exchangeCodeForAgent } from "@/lib/remoteSigning/jobs";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES = ["waiting_code", "code_rejected", "no_pin"] as const;

/**
 * O agente avisa que a janela de PIN do Certisign Desktop está aberta (ou que
 * o código foi recusado) e recebe o código e-Token digitado no iPhone, se já
 * houver. O código nunca é registrado em log.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authenticateAgent(req);
  if ("response" in auth) return auth.response;
  if (!UUID.test(params.id)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const b = auth.body ?? {};
  const state = STATES.includes(b.state) ? (b.state as (typeof STATES)[number]) : "waiting_code";
  const message = typeof b.message === "string" ? b.message.slice(0, 200) : "";

  const otpCode = await exchangeCodeForAgent(auth.clinicId, params.id, state, message);
  return NextResponse.json({ otpCode });
}
