"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import s from "./mobileApp.module.css";

export interface BatchItem {
  id: string;
  title: string;
  subtitle: string;
}

type ItemState = {
  jobId: string | null;
  status: "fila" | "pendente" | "aguardando_aprovacao" | "assinado" | "erro" | "expirado";
  message: string | null;
};

interface JobView {
  status: ItemState["status"];
  errorMessage: string | null;
  needsCode: boolean;
  codePending: boolean;
  codeMessage: string | null;
}

const POLL_MS = 2500;
const DONE: ItemState["status"][] = ["assinado", "erro", "expirado"];

/**
 * "Assinar todas" — contra-assinatura ICP-Brasil da dentista em lote, pelo PC
 * de casa. Os pedidos entram na fila de uma vez; o PC assina um por vez.
 * Normalmente só o primeiro pede o código e-Token: o Certisign Desktop
 * reaproveita a autorização nos seguintes.
 */
export function BatchSignPanel({ clinicId, items }: { clinicId: string; items: BatchItem[] }) {
  const router = useRouter();
  const [states, setStates] = useState<Record<string, ItemState>>({});
  const [running, setRunning] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [codeJob, setCodeJob] = useState<{ jobId: string; message: string | null } | null>(null);
  const [code, setCode] = useState("");
  const [sentCodeFor, setSentCodeFor] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statesRef = useRef(states);
  statesRef.current = states;

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const poll = useCallback(async () => {
    const current = statesRef.current;
    const open = Object.entries(current).filter(([, st]) => st.jobId && !DONE.includes(st.status));
    let waitingCode: { jobId: string; message: string | null } | null = null;
    const updates: Record<string, ItemState> = {};
    await Promise.all(
      open.map(async ([docId, st]) => {
        try {
          const res = await fetch(`/api/clinics/${clinicId}/remote-signing/jobs/${st.jobId}`, { cache: "no-store" });
          if (!res.ok) return;
          const job = (await res.json()).job as JobView;
          updates[docId] = { ...st, status: job.status, message: job.errorMessage };
          if (job.status === "aguardando_aprovacao" && job.needsCode && !job.codePending) {
            waitingCode = { jobId: st.jobId!, message: job.codeMessage };
          }
        } catch {
          /* rede oscilou: tenta no próximo ciclo */
        }
      })
    );
    const merged = { ...statesRef.current, ...updates };
    setStates(merged);
    setCodeJob(waitingCode);
    if (waitingCode && (waitingCode as { message: string | null }).message) setSentCodeFor(null);

    const allDone = Object.values(merged).every((st) => !st.jobId || DONE.includes(st.status));
    if (allDone) {
      setRunning(false);
      router.refresh();
      return;
    }
    timer.current = setTimeout(poll, POLL_MS);
  }, [clinicId, router]);

  async function start() {
    setStartError(null);
    setRunning(true);
    const next: Record<string, ItemState> = {};
    for (const item of items) {
      try {
        const res = await fetch(`/api/clinics/${clinicId}/remote-signing/jobs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentType: "evolution", documentId: item.id }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          if (data?.error === "agent_offline") {
            setStartError("Assinador offline: o PC de casa está desligado ou sem internet.");
            setRunning(false);
            return;
          }
          next[item.id] = { jobId: null, status: "erro", message: data?.message || "Não deu pra pedir a assinatura." };
          continue;
        }
        next[item.id] = { jobId: data.job.id, status: data.job.status, message: null };
      } catch {
        next[item.id] = { jobId: null, status: "erro", message: "Sem conexão." };
      }
    }
    setStates(next);
    statesRef.current = next;
    timer.current = setTimeout(poll, POLL_MS);
  }

  async function sendCode() {
    if (!codeJob) return;
    const digits = code.replace(/\D/g, "");
    if (digits.length < 4) {
      setCodeError("Digite o código e-Token do app Certisign.");
      return;
    }
    setCodeError(null);
    setSentCodeFor(codeJob.jobId);
    const res = await fetch(`/api/clinics/${clinicId}/remote-signing/jobs/${codeJob.jobId}/code`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: digits }),
    }).catch(() => null);
    if (!res?.ok) {
      setSentCodeFor(null);
      setCodeError("Não deu pra enviar o código. Tente de novo.");
      return;
    }
    setCode("");
    setCodeJob(null);
  }

  async function paste() {
    try {
      const digits = (await navigator.clipboard.readText()).replace(/\D/g, "");
      if (digits) setCode(digits);
    } catch {
      setCodeError("Não deu pra colar automaticamente — toque no campo e cole.");
    }
  }

  const started = Object.keys(states).length > 0;
  const signed = Object.values(states).filter((st) => st.status === "assinado").length;
  const failed = Object.values(states).filter((st) => st.status === "erro" || st.status === "expirado").length;
  const showCode = codeJob && sentCodeFor !== codeJob.jobId;

  return (
    <div className={s.card} style={{ borderColor: "var(--sign-line)", background: "var(--sign-tint)" }}>
      {!started && (
        <>
          <p style={{ margin: "0 0 4px", fontWeight: 700 }}>
            {items.length} evolu{items.length === 1 ? "ção" : "ções"} para você assinar
          </p>
          <p className={s.cardHint} style={{ margin: "0 0 12px" }}>
            Assinatura digital ICP-Brasil pelo PC de casa. Normalmente só a primeira pede o código e-Token.
          </p>
          {startError && <div className={s.error}>{startError}</div>}
          <button type="button" className={s.primary} disabled={running} onClick={start}>
            {running ? "Enviando…" : `Assinar ${items.length === 1 ? "agora" : `todas (${items.length})`}`}
          </button>
        </>
      )}

      {started && (
        <>
          <p style={{ margin: "0 0 10px", fontWeight: 700 }}>
            {running ? `✍️ Assinando… ${signed} de ${items.length}` : `✓ ${signed} de ${items.length} assinada${signed === 1 ? "" : "s"}`}
            {failed > 0 && ` · ${failed} com problema`}
          </p>

          {showCode && (
            <div style={{ marginBottom: 12 }}>
              <p style={{ margin: "0 0 4px", fontWeight: 700, color: "var(--sign)" }}>🔑 Digite o código e-Token</p>
              <p className={s.cardHint} style={{ margin: "0 0 8px" }}>
                App Certisign → aba <strong>e-Token</strong> → copie o código.
              </p>
              {(codeError || codeJob?.message) && <div className={s.error}>{codeError || codeJob?.message}</div>}
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className={s.field}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ""))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="Código"
                  style={{ textAlign: "center", letterSpacing: 3, fontSize: 20 }}
                />
                <button type="button" className={s.chip} onClick={paste}>
                  Colar
                </button>
              </div>
              <div style={{ height: 8 }} />
              <button type="button" className={s.primary} onClick={sendCode}>
                Assinar
              </button>
            </div>
          )}

          <div className={s.list}>
            {items.map((item) => {
              const st = states[item.id];
              const icon =
                !st || st.status === "fila" || st.status === "pendente"
                  ? "⏳"
                  : st.status === "aguardando_aprovacao"
                    ? "✍️"
                    : st.status === "assinado"
                      ? "✅"
                      : "⚠️";
              return (
                <div key={item.id} className={s.row} style={{ minHeight: 52 }}>
                  <span aria-hidden="true">{icon}</span>
                  <span className={s.rowMain}>
                    <span className={s.rowTitle}>{item.title}</span>
                    <span className={s.rowSub}>{st?.message && st.status !== "assinado" ? st.message : item.subtitle}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
