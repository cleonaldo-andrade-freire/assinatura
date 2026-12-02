import crypto from "crypto";

/**
 * Autenticação das chamadas do agente do PC de casa: HMAC-SHA256 com segredo
 * compartilhado (REMOTE_SIGNING_SECRET na Vercel = o mesmo no PC), sobre
 * timestamp + nonce + método + caminho + SHA-256 do corpo. O mesmo formato é
 * gerado em agent/Services/RemoteSigningWorker.cs.
 *
 * Headers: X-Agent-Timestamp (unix, segundos), X-Agent-Nonce, X-Agent-Signature (hex).
 */
export const MAX_CLOCK_SKEW_SECONDS = 120;

export function canonicalString(timestamp: string, nonce: string, method: string, path: string, body: string): string {
  const bodyHash = crypto.createHash("sha256").update(body, "utf8").digest("hex");
  return `${timestamp}\n${nonce}\n${method.toUpperCase()}\n${path}\n${bodyHash}`;
}

export function signRequest(secret: string, timestamp: string, nonce: string, method: string, path: string, body: string): string {
  return crypto.createHmac("sha256", secret).update(canonicalString(timestamp, nonce, method, path, body)).digest("hex");
}

export type HmacCheck = { ok: true; nonce: string } | { ok: false; reason: string };

/** Valida assinatura e janela de tempo. O nonce (anti-replay) é checado depois, no banco. */
export function verifyRequest(
  secret: string,
  headers: { timestamp: string | null; nonce: string | null; signature: string | null },
  method: string,
  path: string,
  body: string,
  nowMs: number = Date.now()
): HmacCheck {
  const { timestamp, nonce, signature } = headers;
  if (!timestamp || !nonce || !signature) return { ok: false, reason: "missing_headers" };
  if (!/^\d{9,11}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };
  if (!/^[A-Za-z0-9-]{16,64}$/.test(nonce)) return { ok: false, reason: "bad_nonce" };
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) return { ok: false, reason: "stale_timestamp" };

  const expected = Buffer.from(signRequest(secret, timestamp, nonce, method, path, body), "hex");
  let given: Buffer;
  try {
    given = Buffer.from(signature, "hex");
  } catch {
    return { ok: false, reason: "bad_signature" };
  }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return { ok: false, reason: "bad_signature" };
  }
  return { ok: true, nonce };
}
