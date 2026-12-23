"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { guessPixKeyType, type PixKeyType } from "@/lib/pix";
import styles from "@/styles/shell.module.css";

const TYPE_LABEL: Record<PixKeyType, string> = {
  cpf_cnpj: "CPF / CNPJ",
  celular: "Celular",
  email: "E-mail",
  aleatoria: "Chave aleatória",
};

/** Chave Pix da clínica — vira QR Code / copia e cola na hora de receber. */
export function PixSettings({
  clinicId,
  initialKey,
  initialName,
  initialCity,
  clinicName,
}: {
  clinicId: string;
  initialKey: string | null;
  initialName: string | null;
  initialCity: string | null;
  clinicName: string;
}) {
  const router = useRouter();
  const [type, setType] = useState<PixKeyType>(initialKey ? guessPixKeyType(initialKey) : "cpf_cnpj");
  const [key, setKey] = useState(initialKey ?? "");
  const [name, setName] = useState(initialName ?? clinicName);
  const [city, setCity] = useState(initialCity ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/pix`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, key, receiver_name: name, city }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.message || "Falha ao salvar.");
      if (data.pix?.key) setKey(data.pix.key);
      setSaved(true);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className={styles.form}>
      <p className={styles.hint} style={{ margin: 0 }}>
        Ao receber um pagamento por Pix, o sistema mostra o QR Code e o Pix copia e cola já com o valor, pra passar
        ao paciente (ou enviar pelo WhatsApp). A confirmação continua manual: confira no app do banco e dê baixa.
      </p>
      <div className={styles.formRow} style={{ gridTemplateColumns: "180px 1fr" }}>
        <div className={styles.field}>
          <label className={styles.label}>Tipo de chave</label>
          <select className={styles.select} value={type} onChange={(e) => setType(e.target.value as PixKeyType)}>
            {(Object.keys(TYPE_LABEL) as PixKeyType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.field}>
          <label className={styles.label}>Chave Pix</label>
          <input className={styles.input} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Deixe vazio pra não usar" />
        </div>
      </div>
      <div className={styles.formRow}>
        <div className={styles.field}>
          <label className={styles.label}>Nome do recebedor</label>
          <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <span className={styles.hint}>Como aparece no app do banco do paciente (até 25 letras).</span>
        </div>
        <div className={styles.field}>
          <label className={styles.label}>Cidade</label>
          <input className={styles.input} value={city} onChange={(e) => setCity(e.target.value)} maxLength={60} />
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={saving}>
          {saving ? "Salvando…" : "Salvar"}
        </button>
        {saved && <span style={{ fontSize: 13, color: "var(--brand)" }}>Salvo ✓</span>}
        {error && <span style={{ fontSize: 13, color: "var(--danger)" }}>{error}</span>}
      </div>
    </form>
  );
}
