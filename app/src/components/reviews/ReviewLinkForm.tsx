"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/styles/shell.module.css";

/** Link "escrever avaliação" do Google — é para onde o paciente vai ao tocar no pedido. */
export function ReviewLinkForm({ clinicId, currentUrl }: { clinicId: string; currentUrl: string | null }) {
  const router = useRouter();
  const [url, setUrl] = useState(currentUrl ?? "");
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
        body: JSON.stringify({ google_review_url: url.trim() || null }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setMsg({ text: data?.message || "Não foi possível salvar.", ok: false });
        return;
      }
      setMsg({ text: "Link salvo.", ok: true });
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
