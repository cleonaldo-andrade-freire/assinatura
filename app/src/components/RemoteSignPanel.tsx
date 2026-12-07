"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/styles/shell.module.css";

type Phase =
  | { kind: "idle" }
  | { kind: "starting" }
  | {
      kind: "waiting";
      jobId: string;
      approval: boolean;
      needsCode: boolean;
      codePending: boolean;
      codeMessage: string | null;
    }
  | { kind: "done" }
  | { kind: "error"; title: string; message: string };

type AgentStatus = {
  configured: boolean;
  online: boolean;
  lastSeenAt: string | null;
  certHolder: string | null;
  lastError: string | null;
};

const POLL_MS = 2500;

/**
 * "Assinar pelo PC de casa" — pede a assinatura ICP-Brasil de um documento
 * pendente ao agente que fica ligado no PC de casa (ver
 * agent/REMOTE_SIGNING.md). Pensado pro iPhone: um botão, o aviso pra aprovar
 * no app Certisign, acompanhamento por polling e, no fim, compartilhar o PDF.
 */
export function RemoteSignPanel({
  clinicId,
  documentType,
  documentId,
  downloadUrl,
  fileName,
  onSigned,
}: {
  clinicId: string;
  documentType: "prescription" | "certificate";
  documentId: string;
  downloadUrl: string;
  fileName: string;
  /** Chamado quando a assinatura termina (o app do celular esconde a via sem assinatura). */
  onSigned?: () => void;
}) {
  const router = useRouter();
  const [agent, setAgent] = useState<AgentStatus | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadAgent = useCallback(async () => {
    try {
      const res = await fetch(`/api/clinics/${clinicId}/remote-signing/status`, { cache: "no-store" });
      if (res.ok) setAgent(await res.json());
    } catch {
      /* sem rede: o botão continua disponível, o erro aparece ao tocar */
    }
  }, [clinicId]);

  useEffect(() => {
    loadAgent();
    // Atualiza o status do PC de casa enquanto a tela está aberta (senão fica
    // mostrando o estado de quando a página abriu).
    const refresh = setInterval(loadAgent, 15000);
    return () => {
      clearInterval(refresh);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [loadAgent]);

  const poll = useCallback(
    async (jobId: string) => {
      try {
        const res = await fetch(`/api/clinics/${clinicId}/remote-signing/jobs/${jobId}`, { cache: "no-store" });
        const data = await res.json().catch(() => null);
        const status: string | undefined = data?.job?.status;
        if (status === "assinado") {
          setPhase({ kind: "done" });
          onSigned?.();
          router.refresh();
          return;
        }
        if (status === "erro" || status === "expirado") {
          const msg: string = data.job.errorMessage || "";
          setPhase({
            kind: "error",
            title: /recusad/i.test(msg) ? "Assinatura recusada" : status === "expirado" ? "Tempo esgotado" : "Não foi possível assinar",
            message: msg || "Tente novamente.",
          });
          loadAgent();
          return;
        }
        setPhase({
          kind: "waiting",
          jobId,
          approval: status === "aguardando_aprovacao",
          needsCode: !!data?.job?.needsCode,
          codePending: !!data?.job?.codePending,
          codeMessage: data?.job?.codeMessage ?? null,
        });
        // Código recusado pela Certisign: libera o campo pra um código novo.
        if (data?.job?.codeMessage) setCodeSent(false);
      } catch {
        /* falha de rede momentânea: tenta de novo no próximo ciclo */
      }
      timer.current = setTimeout(() => poll(jobId), POLL_MS);
    },
    [clinicId, loadAgent, router, onSigned]
  );

  async function sendCode(jobId: string) {
    const digits = code.replace(/\D/g, "");
    if (digits.length < 4) {
      setCodeError("Digite o código e-Token do app Certisign.");
      return;
    }
    setCodeError(null);
    setCodeSent(true);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/remote-signing/jobs/${jobId}/code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: digits }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setCodeSent(false);
        setCodeError(data?.message || "Não deu pra enviar o código. Tente de novo.");
        return;
      }
      setCode("");
      setPhase((p) => (p.kind === "waiting" ? { ...p, codePending: true, codeMessage: null } : p));
    } catch {
      setCodeSent(false);
      setCodeError("Sem conexão. Tente de novo.");
    }
  }

  async function pasteCode() {
    try {
      const text = await navigator.clipboard.readText();
      const digits = text.replace(/\D/g, "");
      if (digits) setCode(digits);
    } catch {
      setCodeError("Não deu pra colar automaticamente — toque no campo e cole.");
    }
  }

  async function start() {
    setCode("");
    setCodeSent(false);
    setCodeError(null);
    setPhase({ kind: "starting" });
    try {
      const res = await fetch(`/api/clinics/${clinicId}/remote-signing/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentType, documentId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setPhase({
          kind: "error",
          title: data?.error === "agent_offline" ? "Assinador offline" : "Não foi possível pedir a assinatura",
          message:
            data?.error === "agent_offline"
              ? "O PC de casa está desligado ou sem internet."
              : data?.message || "Tente novamente em instantes.",
        });
        loadAgent();
        return;
      }
      setPhase({
        kind: "waiting",
        jobId: data.job.id,
        approval: data.job.status === "aguardando_aprovacao",
        needsCode: false,
        codePending: false,
        codeMessage: null,
      });
      timer.current = setTimeout(() => poll(data.job.id), POLL_MS);
    } catch {
      setPhase({ kind: "error", title: "Sem conexão", message: "Verifique a internet do celular e tente novamente." });
    }
  }

  async function share() {
    try {
      const res = await fetch(downloadUrl);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const file = new File([blob], fileName, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: fileName });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
    }
    window.open(downloadUrl, "_blank", "noopener,noreferrer");
  }

  // Assinatura remota não configurada nesta clínica: não mostra nada.
  if (agent && !agent.configured) return null;

  const box: React.CSSProperties = {
    border: "1px solid var(--sign-line)",
    background: "var(--sign-tint)",
    borderRadius: "var(--radius-sm)",
    padding: "14px 16px",
    marginBottom: 16,
  };
  const bigBtn: React.CSSProperties = { minHeight: 44, fontSize: 15, width: "100%", justifyContent: "center" };

  if (phase.kind === "done") {
    return (
      <div style={{ ...box, borderColor: "var(--brand-bright)", background: "var(--brand-tint)" }}>
        <p style={{ margin: "0 0 10px", fontWeight: 700, color: "var(--brand-deeper)" }}>✓ Documento assinado digitalmente</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={share} className={`${styles.btn} ${styles.btnPrimary}`} style={{ ...bigBtn, flex: "1 1 160px" }}>
            Compartilhar PDF
          </button>
          <a href={downloadUrl} target="_blank" rel="noreferrer" className={`${styles.btn} ${styles.btnGhost}`} style={{ ...bigBtn, flex: "1 1 120px" }}>
            Baixar
          </a>
        </div>
      </div>
    );
  }

  if (phase.kind === "waiting" && phase.needsCode && !phase.codePending && !codeSent) {
    const jobId = phase.jobId;
    return (
      <div style={box} aria-live="polite">
        <p style={{ margin: 0, fontWeight: 700, color: "var(--sign)" }}>🔑 Digite o código e-Token</p>
        <p style={{ margin: "6px 0 10px", fontSize: 13.5, color: "var(--ink-soft)" }}>
          Abra o app Certisign → aba <strong>e-Token</strong> → copie o código e cole aqui.
        </p>
        {(phase.codeMessage || codeError) && (
          <p style={{ margin: "0 0 10px", fontSize: 13.5, color: "var(--danger)", fontWeight: 600 }}>
            {codeError || phase.codeMessage}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendCode(jobId);
          }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ""))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="Código"
            aria-label="Código e-Token"
            className={styles.input}
            style={{ flex: "1 1 120px", fontSize: 20, letterSpacing: 3, textAlign: "center", minHeight: 44 }}
            autoFocus
          />
          <button type="button" onClick={pasteCode} className={`${styles.btn} ${styles.btnGhost}`} style={{ minHeight: 44 }}>
            Colar
          </button>
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} style={{ ...bigBtn, flex: "1 1 100%" }}>
            Assinar
          </button>
        </form>
      </div>
    );
  }

  if (phase.kind === "waiting" || phase.kind === "starting") {
    const signing = phase.kind === "waiting" && (phase.codePending || codeSent);
    const claimed = phase.kind === "waiting" && phase.approval;
    return (
      <div style={box} aria-live="polite">
        <p style={{ margin: 0, fontWeight: 700, color: "var(--sign)" }}>
          {signing ? "✍️ Assinando…" : claimed ? "⏳ Abrindo a assinatura no PC de casa…" : "⏳ Enviando para o PC de casa…"}
        </p>
        <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--ink-soft)" }}>
          {signing
            ? "O PC de casa está usando o código. O PDF assinado aparece aqui sozinho em alguns segundos."
            : claimed
              ? "Em instantes vai aparecer aqui o campo pro código e-Token."
              : "O PC de casa busca o pedido em até 10 segundos."}
        </p>
      </div>
    );
  }

  const offline = agent && !agent.online;
  return (
    <div style={box}>
      {phase.kind === "error" && (
        <div style={{ marginBottom: 10 }}>
          <p style={{ margin: 0, fontWeight: 700, color: "var(--danger)" }}>{phase.title}</p>
          <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--ink-soft)" }}>{phase.message}</p>
        </div>
      )}
      <button type="button" onClick={start} className={`${styles.btn} ${styles.btnPrimary}`} style={bigBtn}>
        {phase.kind === "error" ? "Tentar novamente" : "Assinar pelo PC de casa"}
      </button>
      <p style={{ margin: "8px 0 0", fontSize: 12.5, color: "var(--ink-soft)" }}>
        {offline
          ? `⚠️ PC de casa offline${agent?.lastSeenAt ? ` (último contato ${new Date(agent.lastSeenAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })})` : ""}. Dá pra assinar depois no computador do consultório.`
          : agent?.online
            ? `🟢 PC de casa online${agent.certHolder ? ` — ${agent.certHolder}` : ""}`
            : "Verificando o PC de casa…"}
      </p>
      {/* Só problemas de configuração do PC (PIN, certificado). Resultado de um
          pedido anterior ("expirado: …", "recusado: …") já aparece no próprio
          documento e aqui só confundia com o documento atual. */}
      {agent?.online && agent.lastError && !/^(expirado|recusado|erro):/i.test(agent.lastError) && (
        <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--warn)" }}>⚠️ {agent.lastError}</p>
      )}
    </div>
  );
}
