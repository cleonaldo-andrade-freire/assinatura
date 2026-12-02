/** Regras puras (sem banco) da assinatura remota — testadas em state.test.ts. */

export type RemoteDocumentType = "prescription" | "certificate" | "evolution";
export type RemoteSignJobStatus = "pendente" | "aguardando_aprovacao" | "assinado" | "erro" | "expirado";

export interface RemoteSignJob {
  id: string;
  clinic_id: string;
  document_type: RemoteDocumentType;
  document_id: string;
  status: RemoteSignJobStatus;
  previous_document_status: string;
  signature_session_id: string | null;
  hash_to_sign_base64: string | null;
  signed_pdf_sha256: string | null;
  error_message: string | null;
  requested_by: string | null;
  created_at: string;
  claimed_at: string | null;
  finished_at: string | null;
  needs_code: boolean;
  code_requested_at: string | null;
  otp_code: string | null;
  code_message: string | null;
}

/** Código e-Token do app Certisign: só dígitos (aceita colar com espaço). */
export function normalizeOtpCode(raw: string): string | null {
  const digits = raw.replace(/\s+/g, "");
  return /^\d{4,10}$/.test(digits) ? digits : null;
}

/** O agente consulta a cada ~10 s; sem notícia há 45 s = offline. */
export const AGENT_ONLINE_WINDOW_MS = 45_000;
/** Pedido que o PC de casa não buscou nesse tempo expira — se o PC estiver offline. */
export const PICKUP_TIMEOUT_MS = 90_000;
/** Pedido na fila (lote, PC online processando um por vez) espera no máximo isso. */
export const QUEUE_TIMEOUT_MS = 15 * 60_000;
/** O agente desiste em 3 min; o backend dá uma folga antes de expirar sozinho. */
export const APPROVAL_TIMEOUT_MS = 210_000;

export function isAgentOnline(lastSeenAt: string | null | undefined, now = new Date()): boolean {
  if (!lastSeenAt) return false;
  return now.getTime() - new Date(lastSeenAt).getTime() <= AGENT_ONLINE_WINDOW_MS;
}

/** Motivo da expiração, ou null se o pedido ainda está dentro do prazo. */
export function expiryReason(
  job: Pick<RemoteSignJob, "status" | "created_at" | "claimed_at">,
  now = new Date(),
  agentOnline = false
): string | null {
  const t = now.getTime();
  const waiting = t - new Date(job.created_at).getTime();
  // Com o PC online, um pedido pendente está só esperando a vez (assinatura
  // em lote, um por vez) — não expira por isso.
  if (job.status === "pendente" && ((!agentOnline && waiting > PICKUP_TIMEOUT_MS) || waiting > QUEUE_TIMEOUT_MS)) {
    return "O PC de casa não respondeu. Ele pode estar desligado, sem internet ou com o agente fechado.";
  }
  if (
    job.status === "aguardando_aprovacao" &&
    t - new Date(job.claimed_at ?? job.created_at).getTime() > APPROVAL_TIMEOUT_MS
  ) {
    return "O código e-Token não chegou a tempo.";
  }
  return null;
}
