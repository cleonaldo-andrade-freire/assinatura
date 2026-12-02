import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "./hmac";
import { consumeNonce, getRemoteSigningConfig } from "./jobs";

/** Corpo máximo aceito do agente (cadeia de certificados + assinatura cabem com folga). */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * Lê o corpo e autentica a chamada do agente (HMAC + janela de tempo + nonce).
 * Devolve a clínica e o JSON do corpo, ou a resposta de erro pronta.
 */
export async function authenticateAgent(
  req: NextRequest
): Promise<{ clinicId: string; body: any } | { response: NextResponse }> {
  const config = getRemoteSigningConfig();
  if (!config) return { response: NextResponse.json({ error: "not_configured" }, { status: 503 }) };

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return { response: NextResponse.json({ error: "too_large" }, { status: 413 }) };
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    return { response: NextResponse.json({ error: "too_large" }, { status: 413 }) };
  }

  const check = verifyRequest(
    config.secret,
    {
      timestamp: req.headers.get("x-agent-timestamp"),
      nonce: req.headers.get("x-agent-nonce"),
      signature: req.headers.get("x-agent-signature"),
    },
    req.method,
    req.nextUrl.pathname,
    raw
  );
  if (!check.ok) {
    console.warn(`[remote-signing] chamada do agente recusada: ${check.reason}`);
    return { response: NextResponse.json({ error: "unauthorized", reason: check.reason }, { status: 401 }) };
  }
  if (!(await consumeNonce(check.nonce))) {
    console.warn("[remote-signing] chamada do agente recusada: nonce repetido");
    return { response: NextResponse.json({ error: "unauthorized", reason: "replayed_nonce" }, { status: 401 }) };
  }

  let body: any = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return { response: NextResponse.json({ error: "invalid_body" }, { status: 400 }) };
  }
  return { clinicId: config.clinicId, body };
}
