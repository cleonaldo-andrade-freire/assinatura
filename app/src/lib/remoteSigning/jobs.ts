import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { issuePrescription, finishPrescriptionExternalSignature } from "@/lib/prescriptions";
import { issueCertificate, finishCertificateExternalSignature } from "@/lib/certificates";
import { issueEvolutionDentistSignature, finishEvolutionDentistSignature } from "@/lib/evolutionDentistSignature";
import { expiryReason, isAgentOnline, type RemoteSignJob, type RemoteDocumentType } from "./state";

export * from "./state";

/** Atestado/receituário têm `status` próprio; a evolução usa `dentist_signature_status`. */
const DOC_TABLE: Record<RemoteDocumentType, "prescriptions" | "certificates" | "treatment_evolutions"> = {
  prescription: "prescriptions",
  certificate: "certificates",
  evolution: "treatment_evolutions",
};

/** Mensagens dos erros de lib/evolutionDentistSignature.ts. */
const EVOLUTION_ERRORS: Record<string, string> = {
  already_signed: "Esta evolução já foi assinada pela dentista.",
  patient_not_signed: "O paciente ainda não assinou esta evolução.",
  dentist_not_configured: "Cadastre o nome e o CRO da dentista em Configurações.",
  provider_not_supported_for_evolutions: "O provedor de assinatura não suporta evoluções.",
};

/** Status de documento a partir dos quais dá pra pedir assinatura remota. */
const SIGNABLE_DOCUMENT_STATUSES = ["pendente_assinatura", "falha"];

export class RemoteSigningError extends Error {
  constructor(
    readonly code: "not_found" | "not_signable" | "agent_offline" | "not_configured" | "provider_not_supported",
    message: string
  ) {
    super(message);
  }
}

/** Clínica e segredo do agente remoto (variáveis de ambiente na Vercel). */
export function getRemoteSigningConfig(): { clinicId: string; secret: string } | null {
  const clinicId = process.env.REMOTE_SIGNING_CLINIC_ID?.trim();
  const secret = process.env.REMOTE_SIGNING_SECRET?.trim();
  if (!clinicId || !secret || secret.length < 32) return null;
  return { clinicId, secret };
}

export async function getAgentStatus(supabase: SupabaseClient, clinicId: string) {
  const { data } = await supabase
    .from("remote_signing_agents")
    .select("last_seen_at, agent_version, cert_holder, cert_not_after, last_error")
    .eq("clinic_id", clinicId)
    .maybeSingle();
  return {
    configured: getRemoteSigningConfig()?.clinicId === clinicId,
    online: !!data && isAgentOnline(data.last_seen_at),
    lastSeenAt: (data?.last_seen_at as string | undefined) ?? null,
    certHolder: (data?.cert_holder as string | undefined) ?? null,
    certNotAfter: (data?.cert_not_after as string | undefined) ?? null,
    lastError: (data?.last_error as string | undefined) ?? null,
  };
}

/** Volta o documento pro status de antes do pedido, se ele ficou preso no meio do caminho. */
async function revertDocument(supabase: SupabaseClient, job: RemoteSignJob) {
  // A evolução não muda de status ao preparar a assinatura — nada a desfazer.
  if (job.document_type === "evolution") return;
  await supabase
    .from(DOC_TABLE[job.document_type])
    .update({ status: job.previous_document_status })
    .eq("id", job.document_id)
    .in("status", ["aguardando_assinatura", "falha"]);
}

async function finishJob(
  supabase: SupabaseClient,
  job: RemoteSignJob,
  status: "erro" | "expirado",
  errorMessage: string
) {
  const { data } = await supabase
    .from("remote_sign_jobs")
    .update({ status, error_message: errorMessage, otp_code: null, finished_at: new Date().toISOString() })
    .eq("id", job.id)
    .in("status", ["pendente", "aguardando_aprovacao"])
    .select("id");
  if (data?.length) await revertDocument(supabase, job);
}

/** Expira (preguiçosamente, sem cron) pedidos que passaram do tempo. */
export async function expireStaleJobs(supabase: SupabaseClient, clinicId: string, now = new Date()) {
  const { data } = await supabase
    .from("remote_sign_jobs")
    .select("*")
    .eq("clinic_id", clinicId)
    .in("status", ["pendente", "aguardando_aprovacao"]);
  if (!data?.length) return;
  const { online } = await getAgentStatus(supabase, clinicId);
  for (const job of data as RemoteSignJob[]) {
    const reason = expiryReason(job, now, online);
    if (reason) await finishJob(supabase, job, "expirado", reason);
  }
}

export async function createRemoteSignJob(
  clinicId: string,
  documentType: RemoteDocumentType,
  documentId: string,
  requestedBy: string | null
): Promise<RemoteSignJob> {
  if (getRemoteSigningConfig()?.clinicId !== clinicId) {
    throw new RemoteSigningError("not_configured", "A assinatura pelo PC de casa não está configurada para esta clínica.");
  }
  if (process.env.SIGNATURE_PROVIDER !== "local_agent") {
    throw new RemoteSigningError("provider_not_supported", "A assinatura remota só funciona com o agente local (SIGNATURE_PROVIDER=local_agent).");
  }

  const supabase = createSupabaseAdminClient();
  await expireStaleJobs(supabase, clinicId);

  let doc: { id: string; status: string } | null = null;
  if (documentType === "evolution") {
    const { data: ev } = await supabase
      .from("treatment_evolutions")
      .select("id, dentist_signature_status")
      .eq("id", documentId)
      .eq("clinic_id", clinicId)
      .maybeSingle();
    if (ev) {
      // A contra-assinatura da dentista só existe depois da assinatura do paciente.
      const { data: patientSig } = await supabase
        .from("treatment_evolution_signatures")
        .select("id")
        .eq("treatment_evolution_id", documentId)
        .maybeSingle();
      // Mapeia pra régua dos outros documentos: "pendente_assinatura" = dá pra assinar.
      doc = {
        id: ev.id,
        status: ev.dentist_signature_status === "assinada" ? "assinada" : patientSig ? "pendente_assinatura" : "aguardando_paciente",
      };
    }
  } else {
    const { data } = await supabase
      .from(DOC_TABLE[documentType])
      .select("id, status")
      .eq("id", documentId)
      .eq("clinic_id", clinicId)
      .maybeSingle();
    doc = data as { id: string; status: string } | null;
  }
  if (!doc) throw new RemoteSigningError("not_found", "Documento não encontrado.");

  // Já existe um pedido em andamento pra este documento? Devolve o mesmo.
  const { data: active } = await supabase
    .from("remote_sign_jobs")
    .select("*")
    .eq("document_type", documentType)
    .eq("document_id", documentId)
    .in("status", ["pendente", "aguardando_aprovacao"])
    .maybeSingle();
  if (active) return active as RemoteSignJob;

  if (!SIGNABLE_DOCUMENT_STATUSES.includes(doc.status)) {
    throw new RemoteSigningError(
      "not_signable",
      doc.status === "aguardando_paciente"
        ? "O paciente ainda não assinou esta evolução."
        : "Este documento não está pendente de assinatura."
    );
  }

  const agent = await getAgentStatus(supabase, clinicId);
  if (!agent.online) {
    throw new RemoteSigningError("agent_offline", "Assinador offline: o PC de casa está desligado ou sem internet.");
  }

  const { data: inserted, error } = await supabase
    .from("remote_sign_jobs")
    .insert({
      clinic_id: clinicId,
      document_type: documentType,
      document_id: documentId,
      previous_document_status: doc.status,
      requested_by: requestedBy,
    })
    .select("*")
    .single();
  if (error || !inserted) throw new Error(`Falha ao criar o pedido de assinatura: ${error?.message}`);
  return inserted as RemoteSignJob;
}

export async function getRemoteSignJob(clinicId: string, jobId: string) {
  const supabase = createSupabaseAdminClient();
  await expireStaleJobs(supabase, clinicId);
  const { data } = await supabase
    .from("remote_sign_jobs")
    .select("*")
    .eq("id", jobId)
    .eq("clinic_id", clinicId)
    .maybeSingle();
  return (data as RemoteSignJob | null) ?? null;
}

/**
 * Chamado pelo agente (já autenticado) a cada consulta: registra o heartbeat,
 * expira o que venceu e, se houver pedido na fila, prepara o PDF com o
 * certificado que o agente mandou e devolve o hash pra ele assinar.
 */
export async function pollForAgent(
  clinicId: string,
  agent: { version: string; certChainPem: string; certHolder: string; certNotAfter: string | null; lastError: string | null }
): Promise<{ jobId: string; hashToSignBase64: string } | null> {
  const supabase = createSupabaseAdminClient();
  await supabase.from("remote_signing_agents").upsert({
    clinic_id: clinicId,
    last_seen_at: new Date().toISOString(),
    agent_version: agent.version,
    cert_holder: agent.certHolder || null,
    cert_not_after: agent.certNotAfter,
    last_error: agent.lastError,
  });

  await expireStaleJobs(supabase, clinicId);
  if (!agent.certChainPem) return null;

  const { data: next } = await supabase
    .from("remote_sign_jobs")
    .select("*")
    .eq("clinic_id", clinicId)
    .eq("status", "pendente")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!next) return null;

  // Claim condicional: só um poll pega o pedido, mesmo com duas chamadas simultâneas.
  const { data: claimed } = await supabase
    .from("remote_sign_jobs")
    .update({ status: "aguardando_aprovacao", claimed_at: new Date().toISOString() })
    .eq("id", next.id)
    .eq("status", "pendente")
    .select("*")
    .maybeSingle();
  if (!claimed) return null;
  const job = claimed as RemoteSignJob;

  try {
    let external: { hashToSignBase64: string; signatureSessionId: string } | undefined;
    if (job.document_type === "evolution") {
      const issued = await issueEvolutionDentistSignature(clinicId, job.document_id, agent.certChainPem);
      if (!issued.ok) {
        await finishJob(supabase, job, "erro", EVOLUTION_ERRORS[issued.error] ?? issued.error);
        return null;
      }
      external = "externalSigning" in issued ? issued.externalSigning : undefined;
    } else {
      const issued: any =
        job.document_type === "prescription"
          ? await issuePrescription(job.document_id, agent.certChainPem)
          : await issueCertificate(job.document_id, agent.certChainPem);
      external = issued?._externalSigning;
      if (!external) {
        await finishJob(supabase, job, "erro", issued?.signature_error || "O sistema não conseguiu preparar o documento para assinatura.");
        return null;
      }
    }
    if (!external) {
      await finishJob(supabase, job, "erro", "O sistema não conseguiu preparar o documento para assinatura.");
      return null;
    }
    await supabase
      .from("remote_sign_jobs")
      .update({ signature_session_id: external.signatureSessionId, hash_to_sign_base64: external.hashToSignBase64 })
      .eq("id", job.id);
    return { jobId: job.id, hashToSignBase64: external.hashToSignBase64 };
  } catch (err) {
    await finishJob(supabase, job, "erro", `Falha ao preparar o documento: ${(err as Error).message}`);
    return null;
  }
}

export type AgentResult =
  | { ok: true; signatureBase64: string }
  | { ok: false; kind: "recusado" | "expirado" | "erro"; message: string };

/** Resultado do agente: assinatura (fecha o PDF) ou erro/recusa/expiração. */
export async function completeForAgent(clinicId: string, jobId: string, result: AgentResult): Promise<RemoteSignJob | null> {
  const supabase = createSupabaseAdminClient();
  const { data } = await supabase
    .from("remote_sign_jobs")
    .select("*")
    .eq("id", jobId)
    .eq("clinic_id", clinicId)
    .maybeSingle();
  const job = data as RemoteSignJob | null;
  if (!job || !job.signature_session_id) return null;

  if (!result.ok) {
    const message =
      result.kind === "recusado"
        ? "Assinatura recusada no app Certisign."
        : result.kind === "expirado"
          ? "A aprovação no app Certisign não chegou a tempo."
          : result.message || "Erro no assinador do PC de casa.";
    await finishJob(supabase, job, result.kind === "expirado" ? "expirado" : "erro", message);
    return getRemoteSignJob(clinicId, jobId);
  }

  // Aprovação que chegou depois do pedido expirar ainda vale — a sessão de
  // assinatura continua guardada. Só não sobrescreve um documento que já foi
  // assinado por outro caminho (ex.: no notebook do consultório).
  if (job.status === "assinado") return job;
  const alreadySigned =
    job.document_type === "evolution"
      ? (await supabase.from("treatment_evolutions").select("dentist_signature_status").eq("id", job.document_id).maybeSingle()).data
          ?.dentist_signature_status === "assinada"
      : (await supabase.from(DOC_TABLE[job.document_type]).select("status").eq("id", job.document_id).maybeSingle()).data?.status ===
        "assinado";
  if (alreadySigned) {
    await supabase
      .from("remote_sign_jobs")
      .update({ status: "erro", error_message: "Documento já tinha sido assinado por outro caminho.", finished_at: new Date().toISOString() })
      .eq("id", job.id);
    return getRemoteSignJob(clinicId, jobId);
  }

  try {
    let finished: any;
    if (job.document_type === "evolution") {
      const done = await finishEvolutionDentistSignature(clinicId, job.document_id, job.signature_session_id, result.signatureBase64);
      if (!done.ok) throw new Error(EVOLUTION_ERRORS[done.error] ?? done.error);
      const { data: ev } = await supabase.from("treatment_evolutions").select("dentist_pdf_sha256").eq("id", job.document_id).maybeSingle();
      finished = { sha256: ev?.dentist_pdf_sha256 ?? null };
    } else {
      finished =
        job.document_type === "prescription"
          ? await finishPrescriptionExternalSignature(job.document_id, job.signature_session_id, result.signatureBase64)
          : await finishCertificateExternalSignature(job.document_id, job.signature_session_id, result.signatureBase64);
    }
    await supabase
      .from("remote_sign_jobs")
      .update({
        status: "assinado",
        error_message: null,
        otp_code: null,
        signed_pdf_sha256: finished?.sha256 ?? null,
        finished_at: new Date().toISOString(),
      })
      .eq("id", job.id);
  } catch (err) {
    await supabase
      .from("remote_sign_jobs")
      .update({
        status: "erro",
        error_message: `Falha ao finalizar o PDF: ${(err as Error).message}`,
        otp_code: null,
        finished_at: new Date().toISOString(),
      })
      .eq("id", job.id);
    await revertDocument(supabase, job);
  }
  return getRemoteSignJob(clinicId, jobId);
}

/**
 * Agente → sistema enquanto a janela de PIN está aberta no PC: marca que o
 * iPhone precisa pedir o código e-Token e, se a dentista já digitou, entrega
 * o código UMA vez (apagando do banco na mesma operação).
 */
export async function exchangeCodeForAgent(
  clinicId: string,
  jobId: string,
  state: "waiting_code" | "code_rejected" | "no_pin",
  message: string
): Promise<string | null> {
  const supabase = createSupabaseAdminClient();
  const { data } = await supabase
    .from("remote_sign_jobs")
    .select("id, status, otp_code, code_requested_at")
    .eq("id", jobId)
    .eq("clinic_id", clinicId)
    .maybeSingle();
  if (!data || data.status !== "aguardando_aprovacao") return null;

  const patch: Record<string, unknown> = { needs_code: true };
  if (!data.code_requested_at) patch.code_requested_at = new Date().toISOString();
  if (state === "code_rejected") {
    patch.otp_code = null;
    patch.code_message = message
      ? `Código não aceito pela Certisign (${message}). Digite o código novo do app.`
      : "Código não aceito pela Certisign. Digite o código novo do app.";
  } else if (state === "no_pin") {
    patch.code_message = "O PIN do certificado não está configurado no PC de casa.";
  }
  await supabase.from("remote_sign_jobs").update(patch).eq("id", jobId);

  if (state !== "waiting_code" || !data.otp_code) return null;
  // Consome o código só se ainda for o mesmo (entrega única).
  const { data: consumed } = await supabase
    .from("remote_sign_jobs")
    .update({ otp_code: null })
    .eq("id", jobId)
    .eq("otp_code", data.otp_code)
    .select("id");
  return consumed?.length ? (data.otp_code as string) : null;
}

/** iPhone → sistema: guarda o código e-Token pro agente buscar. */
export async function submitOtpCode(clinicId: string, jobId: string, code: string): Promise<boolean> {
  const supabase = createSupabaseAdminClient();
  const { data } = await supabase
    .from("remote_sign_jobs")
    .update({ otp_code: code, code_message: null })
    .eq("id", jobId)
    .eq("clinic_id", clinicId)
    .eq("status", "aguardando_aprovacao")
    .select("id");
  return !!data?.length;
}

/** Anti-replay: grava o nonce; se já existia, a requisição é repetida. */
export async function consumeNonce(nonce: string): Promise<boolean> {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("remote_signing_nonces").insert({ nonce });
  if (Math.random() < 0.05) {
    await supabase
      .from("remote_signing_nonces")
      .delete()
      .lt("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  }
  return !error;
}
