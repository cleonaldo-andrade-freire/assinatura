"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { REVIEW_LINK_PLACEHOLDER, REVIEW_NAME_PLACEHOLDER } from "@/lib/googleReviews";
import styles from "@/styles/shell.module.css";

/** Link "escrever avaliação" do Google (para onde o paciente vai) e o texto padrão do pedido. */
export function ReviewLinkForm({
  clinicId,
  currentUrl,
  currentMessage,
  systemMessage,
}: {
  clinicId: string;
  currentUrl: string | null;
  currentMessage: string | null;
  /** Texto do sistema — usado quando o campo fica vazio. */
  systemMessage: string;
}) {
  const router = useRouter();
  const [url, setUrl] = useState(currentUrl ?? "");
  const [message, setMessage] = useState(currentMessage ?? systemMessage);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/google-reviews`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          google_review_url: url.trim() || null,
          // Igual ao do sistema = não guarda (continua acompanhando o texto do sistema).
          google_review_message: message.trim() && message.trim() !== systemMessage.trim() ? message.trim() : null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setMsg({ text: data?.message || "Não foi possível salvar.", ok: false });
        return;
      }
      setMsg({ text: "Salvo.", ok: true });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <div className={styles.field}>
        <label htmlFor="googleReviewUrl" className={styles.label}>
          Link de avaliação do Google
        </label>
        <input
          id="googleReviewUrl"
          className={styles.input}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://g.page/r/.../review"
          inputMode="url"
        />
        <span className={styles.hint}>
          No Google Perfil da Empresa, em &quot;Pedir avaliações&quot;. É para lá que o paciente vai quando toca no link do WhatsApp.
        </span>
      </div>
      <div className={styles.field} style={{ marginTop: 14 }}>
        <label htmlFor="googleReviewMessage" className={styles.label}>
          Texto padrão do pedido
        </label>
        <textarea
          id="googleReviewMessage"
          className={styles.input}
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={1000}
        />
        <span className={styles.hint}>
          {REVIEW_NAME_PLACEHOLDER} vira o primeiro nome do paciente e {REVIEW_LINK_PLACEHOLDER} vira o link. Dá para ajustar antes de cada envio.
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
        <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>
          {saving ? "Salvando…" : "Salvar"}
        </button>
        {currentUrl && (
          <a href={currentUrl} target="_blank" rel="noreferrer" className={`${styles.btn} ${styles.btnGhost}`}>
            Testar link
          </a>
        )}
        {msg && <span style={{ fontSize: 13, color: msg.ok ? "var(--brand)" : "var(--danger)" }}>{msg.text}</span>}
      </div>
    </form>
  );
}
