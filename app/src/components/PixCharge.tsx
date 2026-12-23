"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { pixPayload } from "@/lib/pix";
import { formatMoneyDisplay } from "@/lib/money";

type PixConfig = { key: string; name: string; city: string };

/** Chave Pix da clínica, buscada uma vez por página. */
const configCache = new Map<string, Promise<PixConfig | null>>();
function loadPixConfig(clinicId: string): Promise<PixConfig | null> {
  let p = configCache.get(clinicId);
  if (!p) {
    p = fetch(`/api/clinics/${clinicId}/pix`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d?.pix as PixConfig) ?? null)
      .catch(() => null);
    configCache.set(clinicId, p);
  }
  return p;
}

/**
 * QR Code + Pix copia e cola com o valor, na chave da clínica — aparece
 * quando o meio de pagamento escolhido é Pix. Estático: não confirma sozinho,
 * a baixa continua sendo o botão de confirmar recebimento.
 */
export function PixCharge({
  clinicId,
  amount,
  patientId,
  compact = false,
}: {
  clinicId: string;
  amount: number;
  /** Com paciente: botão de enviar o código pelo WhatsApp da clínica. */
  patientId?: string | null;
  compact?: boolean;
}) {
  const [config, setConfig] = useState<PixConfig | null | undefined>(undefined);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadPixConfig(clinicId).then((c) => {
      if (!cancelled) setConfig(c);
    });
    return () => {
      cancelled = true;
    };
  }, [clinicId]);

  const code = config && amount > 0 ? pixPayload({ key: config.key, name: config.name, city: config.city, amount }) : null;

  useEffect(() => {
    setCopied(false);
    setSendMsg(null);
    if (!code) {
      setQr(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(code, { width: compact ? 180 : 210, margin: 1 })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => setQr(null));
    return () => {
      cancelled = true;
    };
  }, [code, compact]);

  if (config === undefined) return null;

  const box: React.CSSProperties = {
    border: "1px solid var(--line-soft)",
    borderRadius: 12,
    padding: 12,
    display: "grid",
    gap: 10,
    justifyItems: "center",
    textAlign: "center",
    fontSize: 13.5,
  };

  if (!config) {
    return (
      <div style={{ ...box, justifyItems: "start", textAlign: "left" }}>
        <span>
          Pra gerar o QR Code do Pix, cadastre a chave da clínica em{" "}
          <a href="/dashboard/configuracoes" target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>
            Configurações › Pix da clínica
          </a>
          .
        </span>
      </div>
    );
  }
  if (!code) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code!);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function send() {
    if (!patientId) return;
    setSending(true);
    setSendMsg(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/pix/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: patientId, amount }),
      });
      const data = await res.json().catch(() => ({}));
      setSendMsg(res.ok ? { ok: true, text: "Enviado pelo WhatsApp ✓" } : { ok: false, text: data.message || "Falha ao enviar." });
    } finally {
      setSending(false);
    }
  }

  const btn: React.CSSProperties = {
    padding: "8px 14px",
    borderRadius: 10,
    border: "1px solid var(--line)",
    background: "var(--surface, #fff)",
    fontWeight: 600,
    fontSize: 13.5,
    cursor: "pointer",
    font: "inherit",
  };

  return (
    <div style={box}>
      <strong>
        Pix de R$ {formatMoneyDisplay(amount)} · {config.name}
      </strong>
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="QR Code Pix" width={compact ? 180 : 210} height={compact ? 180 : 210} style={{ imageRendering: "pixelated" }} />
      ) : (
        <div style={{ width: compact ? 180 : 210, height: compact ? 180 : 210 }} />
      )}
      <span style={{ color: "var(--ink-soft)", fontSize: 12.5, wordBreak: "break-all" }}>Chave: {config.key}</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <button type="button" style={btn} onClick={copy}>
          {copied ? "Copiado ✓" : "Copiar Pix copia e cola"}
        </button>
        {patientId && (
          <button type="button" style={btn} onClick={send} disabled={sending}>
            {sending ? "Enviando…" : "Enviar ao paciente pelo WhatsApp"}
          </button>
        )}
      </div>
      {sendMsg && <span style={{ fontSize: 13, color: sendMsg.ok ? "var(--brand)" : "var(--danger)" }}>{sendMsg.text}</span>}
      <span style={{ color: "var(--ink-soft)", fontSize: 12 }}>
        Confira no app do banco que o Pix caiu antes de confirmar o recebimento.
      </span>
    </div>
  );
}
