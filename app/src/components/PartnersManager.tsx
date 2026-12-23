"use client";

import { useState } from "react";
import type { Partner } from "@/lib/database.types";
import styles from "@/styles/shell.module.css";

type FormState = { name: string; specialty: string; cro: string; pct: string };
const EMPTY: FormState = { name: "", specialty: "", cro: "", pct: "50" };

/** Cadastro de dentistas parceiros — lista + formulário na mesma tela (padrão de Locais). */
export function PartnersManager({ clinicId, initialPartners }: { clinicId: string; initialPartners: Partner[] }) {
  const [partners, setPartners] = useState(initialPartners);
  const [editing, setEditing] = useState<string | null>(initialPartners.length === 0 ? "new" : null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const res = await fetch(`/api/clinics/${clinicId}/partners`);
    if (res.ok) setPartners((await res.json()).partners ?? []);
  }

  function openEdit(p: Partner) {
    setForm({ name: p.name, specialty: p.specialty ?? "", cro: p.cro ?? "", pct: String(Number(p.default_clinic_pct)) });
    setError(null);
    setEditing(p.id);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const pct = Number(form.pct.replace(",", "."));
    if (!form.name.trim()) return setError("Informe o nome.");
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return setError("Percentual entre 0 e 100.");
    setSaving(true);
    try {
      const isNew = editing === "new";
      const res = await fetch(isNew ? `/api/clinics/${clinicId}/partners` : `/api/clinics/${clinicId}/partners/${editing}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name, specialty: form.specialty || null, cro: form.cro || null, default_clinic_pct: pct }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.message || "Falha ao salvar.");
      setEditing(null);
      setForm(EMPTY);
      await reload();
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(p: Partner) {
    await fetch(`/api/clinics/${clinicId}/partners/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !p.active }),
    });
    await reload();
  }

  return (
    <>
      <div className={styles.panel}>
        <div className={styles.panelHeader} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <p className={styles.panelHeaderTitle}>Parceiros</p>
          {editing === null && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => {
                setForm(EMPTY);
                setError(null);
                setEditing("new");
              }}
            >
              + Novo parceiro
            </button>
          )}
        </div>
        <div className={styles.panelBody}>
          <p className={styles.hint} style={{ margin: "0 0 14px" }}>
            Dentistas de outras especialidades que atendem em parceria. No tratamento você escolhe o parceiro e o
            valor que fica com a clínica — o paciente paga e recebe recibo do valor integral, mas a receita da
            clínica no Financeiro conta só a parte dela.
          </p>

          {editing !== null && (
            <form onSubmit={submit} className={styles.form} style={{ marginBottom: 18 }}>
              <div className={styles.formRow}>
                <div className={styles.field}>
                  <label className={styles.label}>Nome*</label>
                  <input className={styles.input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>Especialidade</label>
                  <input
                    className={styles.input}
                    placeholder="Ex.: Endodontia"
                    value={form.specialty}
                    onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                  />
                </div>
              </div>
              <div className={styles.formRow}>
                <div className={styles.field}>
                  <label className={styles.label}>CRO</label>
                  <input className={styles.input} value={form.cro} onChange={(e) => setForm({ ...form, cro: e.target.value })} />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>% que fica com a clínica (padrão)</label>
                  <input
                    className={styles.input}
                    inputMode="decimal"
                    value={form.pct}
                    onChange={(e) => setForm({ ...form, pct: e.target.value })}
                  />
                  <span className={styles.hint}>Só pré-preenche — em cada tratamento dá pra pôr o valor negociado.</span>
                </div>
              </div>
              {error && <div className="error-box">{error}</div>}
              <div style={{ display: "flex", gap: 10 }}>
                <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>
                  {saving ? "Salvando…" : "Salvar"}
                </button>
                {partners.length > 0 && (
                  <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setEditing(null)}>
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          )}

          {partners.length === 0 ? (
            editing === null && <div className={styles.emptyState}>Nenhum parceiro cadastrado.</div>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {partners.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "10px 12px",
                    border: "1px solid var(--line-soft)",
                    borderRadius: 10,
                    opacity: p.active ? 1 : 0.55,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{p.name}</strong>
                    {!p.active && <span style={{ marginLeft: 8, fontSize: 12, color: "var(--ink-soft)" }}>(desativado)</span>}
                    <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>
                      {[p.specialty, p.cro && `CRO ${p.cro}`, `${Number(p.default_clinic_pct)}% clínica`].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => openEdit(p)}>
                    Editar
                  </button>
                  <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => toggleActive(p)}>
                    {p.active ? "Desativar" : "Reativar"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
