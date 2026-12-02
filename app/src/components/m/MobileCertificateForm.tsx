"use client";

import { useState } from "react";
import { ATTENDANCE_DEFAULT_REASON, CERTIFICATE_SHIFTS } from "@/lib/certificateKind";
import { brDateOnly } from "@/lib/date";
import type { CertificateKind, CertificateShift, CertificateTemplate } from "@/lib/database.types";
import type { ChosenPatient } from "./EmitFlow";
import s from "./mobileApp.module.css";

/** Texto padrão do atestado de afastamento no celular (placeholders resolvidos no PDF). */
const LEAVE_DEFAULT_REASON =
  "Atesto, para os devidos fins, que {{paciente_nome}} esteve sob meus cuidados odontológicos no dia " +
  "{{data_atendimento}}, necessitando de {{dias_afastamento}} dia(s) de afastamento de suas atividades " +
  "a partir de {{data_inicio}}.";

/** Turno pela hora de Brasília — normalmente a declaração sai na saída do paciente. */
function currentShift(): CertificateShift {
  const hour = Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }));
  return hour < 12 ? "manha" : hour < 18 ? "tarde" : "noite";
}

/**
 * Atestado no celular: comparecimento (o mais comum na clínica) já vem
 * pronto com data de hoje e turno pela hora; afastamento é só escolher os
 * dias. O texto já vem preenchido e só abre pra editar se precisar.
 */
export function MobileCertificateForm({
  clinicId,
  patient,
  templates,
  onIssued,
}: {
  clinicId: string;
  patient: ChosenPatient;
  templates: CertificateTemplate[];
  onIssued: (id: string) => void;
}) {
  const today = brDateOnly();
  const [kind, setKind] = useState<CertificateKind>("comparecimento");
  const [shift, setShift] = useState<CertificateShift>(currentShift);
  const [careDate, setCareDate] = useState(today);
  const [restDays, setRestDays] = useState(1);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [reason, setReason] = useState(ATTENDANCE_DEFAULT_REASON);
  const [editingText, setEditingText] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function pickKind(next: CertificateKind) {
    setKind(next);
    setTemplateId(null);
    setReason(next === "comparecimento" ? ATTENDANCE_DEFAULT_REASON : LEAVE_DEFAULT_REASON);
  }

  function pickTemplate(t: CertificateTemplate) {
    if (templateId === t.id) {
      pickKind(kind);
      return;
    }
    setTemplateId(t.id);
    setReason(t.reason_template);
    if (t.rest_days_default != null) {
      setKind("afastamento");
      setRestDays(t.rest_days_default);
    }
  }

  async function submit() {
    setError(null);
    setSending(true);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/certificates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name: patient.name,
          patient_id: patient.id ?? undefined,
          reason: reason.trim(),
          rest_days: kind === "afastamento" ? restDays : 0,
          care_date: careDate,
          starts_on: careDate,
          kind,
          shift: kind === "comparecimento" ? shift : undefined,
          // Sai pendente de assinatura; a assinatura digital vem logo em
          // seguida pelo PC de casa (ou depois, no computador).
          unsigned: true,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          data?.error === "dentist_not_configured"
            ? "Cadastre o responsável técnico em Configurações (versão completa) antes de emitir."
            : data?.message || "Não foi possível emitir. Tente de novo."
        );
        return;
      }
      onIssued(data.certificate.id);
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {error && <div className={s.error}>{error}</div>}

      <div className={s.section}>
        <div className={s.segmented} role="group" aria-label="Tipo">
          <button type="button" aria-pressed={kind === "comparecimento"} onClick={() => pickKind("comparecimento")}>
            Comparecimento
          </button>
          <button type="button" aria-pressed={kind === "afastamento"} onClick={() => pickKind("afastamento")}>
            Afastamento
          </button>
        </div>
      </div>

      {templates.length > 0 && (
        <div className={s.section}>
          <p className={s.sectionLabel}>Modelos</p>
          <div className={s.chips}>
            {templates.map((t) => (
              <button key={t.id} type="button" className={s.chip} aria-pressed={templateId === t.id} onClick={() => pickTemplate(t)}>
                {t.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={s.section}>
        <p className={s.sectionLabel}>Data do atendimento</p>
        <input type="date" className={s.field} value={careDate} max={today} onChange={(e) => setCareDate(e.target.value || today)} />
      </div>

      {kind === "comparecimento" ? (
        <div className={s.section}>
          <p className={s.sectionLabel}>Turno</p>
          <div className={s.segmented} role="group" aria-label="Turno">
            {CERTIFICATE_SHIFTS.map((sh) => (
              <button key={sh.value} type="button" aria-pressed={shift === sh.value} onClick={() => setShift(sh.value)}>
                {sh.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={s.section}>
          <p className={s.sectionLabel}>Dias de afastamento (a partir da data acima)</p>
          <div className={s.stepper}>
            <button type="button" aria-label="Menos um dia" onClick={() => setRestDays((d) => Math.max(1, d - 1))}>
              −
            </button>
            <span className={s.stepperValue}>
              {restDays} {restDays === 1 ? "dia" : "dias"}
            </span>
            <button type="button" aria-label="Mais um dia" onClick={() => setRestDays((d) => Math.min(90, d + 1))}>
              +
            </button>
          </div>
        </div>
      )}

      <div className={s.section}>
        {editingText ? (
          <>
            <p className={s.sectionLabel}>Texto</p>
            <textarea className={s.field} value={reason} onChange={(e) => setReason(e.target.value)} rows={6} />
            <p className={s.cardHint}>
              {"{{paciente_nome}}, {{data_atendimento}}, {{turno}}, {{dias_afastamento}} e {{data_inicio}} são preenchidos no PDF."}
            </p>
          </>
        ) : (
          <button type="button" className={s.linkBtn} onClick={() => setEditingText(true)}>
            ✏️ Editar o texto do documento
          </button>
        )}
      </div>

      <div className={s.stickyActions}>
        <button type="button" className={s.primary} disabled={sending || !reason.trim()} onClick={submit}>
          {sending ? "Emitindo…" : kind === "comparecimento" ? "Emitir declaração" : "Emitir atestado"}
        </button>
      </div>
    </>
  );
}
