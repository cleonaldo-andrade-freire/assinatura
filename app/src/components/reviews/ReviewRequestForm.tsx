"use client";

import { useEffect, useState } from "react";
import { formatTimestampBR } from "@/lib/date";
import { REVIEW_LINK_PLACEHOLDER } from "@/lib/googleReviews";

const DEFAULT_ACTIONS_STYLE: React.CSSProperties = { display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 };

type Loaded = { configured: boolean; defaultMessage: string; lastRequestedAt: string | null };

/**
 * Formulário do pedido de avaliação no Google — mesmo conteúdo no modal do
 * computador e na folha do app do celular. Envio manual: um clique, um
 * paciente. `classes` deixa cada lugar usar os próprios estilos.
 */
export function ReviewRequestForm({
  clinicId,
  appointmentId,
  classes,
  onSent,
  onCancel,
}: {
  clinicId: string;
  appointmentId: string;
  classes: { field?: string; label?: string; input: string; hint?: string; primary: string; ghost: string; error?: string; actions?: string };
  onSent: () => void;
  onCancel: () => void;
}) {
  const [data, setData] = useState<Loaded | null>(null);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/clinics/${clinicId}/appointments/${appointmentId}/review-request`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Loaded) => {
        if (cancelled) return;
        setData(d);
        setMessage(d.defaultMessage);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [clinicId, appointmentId]);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/appointments/${appointmentId}/review-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          body?.error === "send_failed"
            ? "Falha ao enviar — confira se o WhatsApp da clínica está conectado."
            : body?.error === "not_configured"
              ? "O link de avaliação do Google ainda não foi cadastrado (menu Avaliações)."
              : "Não deu certo. Tente de novo."
        );
        return;
      }
      onSent();
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setSending(false);
    }
  }

  if (loadError) return <p className={classes.error}>Não foi possível carregar. Tente de novo.</p>;
  if (!data) return <p className={classes.hint}>Carregando…</p>;

  if (!data.configured) {
    return (
      <>
        <p className={classes.hint}>
          Falta cadastrar o link de avaliação do Google da clínica. A dona da clínica faz isso no menu <strong>Avaliações</strong>.
        </p>
        <div className={classes.actions} style={classes.actions ? undefined : DEFAULT_ACTIONS_STYLE}>
          <button type="button" className={classes.ghost} onClick={onCancel}>
            Fechar
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {data.lastRequestedAt && (
        <p className={classes.hint} style={{ color: "var(--warn)" }}>
          Este paciente já recebeu um pedido de avaliação em {formatTimestampBR(data.lastRequestedAt)}.
        </p>
      )}
      <div className={classes.field}>
        <label htmlFor="reviewMessage" className={classes.label}>
          Mensagem
        </label>
        <textarea
          id="reviewMessage"
          className={classes.input}
          rows={7}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={1000}
        />
      </div>
      <p className={classes.hint}>
        {REVIEW_LINK_PLACEHOLDER} vira o link da avaliação. Vai pelo WhatsApp da clínica, só para este paciente.
      </p>
      {error && <p className={classes.error} style={{ color: "var(--danger)" }}>{error}</p>}
      <div className={classes.actions} style={classes.actions ? undefined : DEFAULT_ACTIONS_STYLE}>
        <button type="button" className={classes.ghost} disabled={sending} onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className={classes.primary} disabled={sending || !message.trim()} onClick={send}>
          {sending ? "Enviando…" : "Enviar pedido de avaliação"}
        </button>
      </div>
    </>
  );
}
