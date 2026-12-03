"use client";

import { useEffect, useState } from "react";
import { PrescriptionItemsEditor } from "@/components/PrescriptionItemsEditor";
import { ExamRequestsEditor } from "@/components/ExamRequestsEditor";
import { hasPrescriptionContent } from "@/lib/prescriptionExams";
import { formatTimestampBR } from "@/lib/date";
import { describePrescriptionVias } from "@/lib/prescriptionControl";
import type { ExamRequest, Prescription, PrescriptionItem, PrescriptionTemplate } from "@/lib/database.types";
import type { ChosenPatient } from "./EmitFlow";
import s from "./mobileApp.module.css";

/**
 * Receituário no celular: os modelos viram "kits" de um toque (ex.:
 * Pós-exodontia) e dá pra repetir o último receituário do paciente. O editor
 * de medicamentos é o mesmo do computador (busca ANVISA, controlado etc.).
 */
export function MobilePrescriptionForm({
  clinicId,
  patient,
  templates,
  onIssued,
}: {
  clinicId: string;
  patient: ChosenPatient;
  templates: PrescriptionTemplate[];
  onIssued: (id: string) => void;
}) {
  const [items, setItems] = useState<PrescriptionItem[]>([]);
  const [exams, setExams] = useState<ExamRequest[]>([]);
  const [notes, setNotes] = useState("");
  const [kitId, setKitId] = useState<string | null>(null);
  const [showExtras, setShowExtras] = useState(false);
  const [last, setLast] = useState<Prescription | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Último receituário do paciente (só pra paciente já cadastrado).
  useEffect(() => {
    if (!patient.id) return;
    let cancelled = false;
    fetch(`/api/clinics/${clinicId}/prescriptions?patient_id=${patient.id}&limit=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setLast((d?.prescriptions?.[0] as Prescription) ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [clinicId, patient.id]);

  function load(source: { items: PrescriptionItem[]; exam_requests?: ExamRequest[] | null; notes: string | null }) {
    setItems(source.items.map(({ dispensed_at, dispensed_by_crf, dispensed_by_pharmacy_cnpj, ...i }) => ({ ...i })));
    setExams((source.exam_requests ?? []).map((e) => ({ ...e })));
    setNotes(source.notes ?? "");
    if ((source.exam_requests?.length ?? 0) > 0 || source.notes) setShowExtras(true);
  }

  function pickKit(t: PrescriptionTemplate) {
    if (kitId === t.id) {
      setKitId(null);
      setItems([]);
      setExams([]);
      setNotes("");
      return;
    }
    setKitId(t.id);
    load({ items: t.items, exam_requests: t.exam_requests, notes: t.notes_template });
  }

  const viaPreview = describePrescriptionVias(items);

  async function submit() {
    setError(null);
    const cleanItems = items
      .filter((i) => i.drug_name.trim())
      .map((i) => ({ ...i, dosage: i.dosage.trim(), instructions: i.instructions.trim() }));
    const cleanExams = exams.filter((e) => e.name.trim()).map((e) => ({ name: e.name.trim(), notes: e.notes?.trim() || undefined }));
    if (!hasPrescriptionContent(cleanItems, cleanExams)) {
      setError("Adicione ao menos um medicamento ou um exame.");
      return;
    }
    if (cleanItems.some((i) => i.control_type === "controlado_especial")) {
      setError("Tem item marcado como controlado especial — esse tipo de receituário não é emitido pelo sistema.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`/api/clinics/${clinicId}/prescriptions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name: patient.name,
          patient_id: patient.id ?? undefined,
          items: cleanItems,
          exam_requests: cleanExams,
          notes: notes.trim() || undefined,
          unsigned: true,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          data?.error === "dentist_not_configured"
            ? "Cadastre o responsável técnico em Configurações, pelo computador, antes de emitir."
            : data?.message || "Não foi possível emitir. Tente de novo."
        );
        return;
      }
      onIssued(data.prescription.id);
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {error && <div className={s.error}>{error}</div>}

      {templates.length > 0 && (
        <div className={s.section}>
          <p className={s.sectionLabel}>Combos</p>
          <div className={s.kitList}>
            {templates.map((t) => {
              const vias = describePrescriptionVias(t.items);
              return (
                <button key={t.id} type="button" className={s.kitCard} aria-pressed={kitId === t.id} onClick={() => pickKit(t)}>
                  <span className={s.kitTitle}>
                    <span>{kitId === t.id ? "✓ " : ""}{t.name}</span>
                    {vias.antimicrobial.length > 0 && <span className={`${s.badge} ${s.badgeWarn}`}>antibiótico 2 vias</span>}
                  </span>
                  <span className={s.kitDrugs}>{t.items.map((i) => i.drug_name).join(" + ")}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {last && (
        <div className={s.section}>
          <div className={s.chips}>
            <button
              type="button"
              className={s.chip}
              onClick={() => {
                setKitId(null);
                load(last);
              }}
            >
              ↻ Repetir último ({formatTimestampBR(last.created_at)})
            </button>
          </div>
        </div>
      )}

      <div className={s.section}>
        <p className={s.sectionLabel}>Medicamentos</p>
        <PrescriptionItemsEditor items={items} onChange={setItems} />
      </div>

      <div className={s.section}>
        {showExtras ? (
          <>
            <p className={s.sectionLabel}>Exames (opcional)</p>
            <ExamRequestsEditor exams={exams} onChange={setExams} />
            <p className={s.sectionLabel} style={{ marginTop: 14 }}>
              Orientações (opcional)
            </p>
            <textarea
              className={s.field}
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: retornar em caso de reação adversa…"
            />
          </>
        ) : (
          <button type="button" className={s.linkBtn} onClick={() => setShowExtras(true)}>
            + Pedir exames ou escrever orientações
          </button>
        )}
      </div>

      <div className={s.stickyActions}>
        {viaPreview.antimicrobial.length > 0 && (
          <div className={s.viasBox}>
            {viaPreview.common.length > 0 && (
              <>
                <strong>Receita comum (1 via):</strong> {viaPreview.common.join(", ")}
                <br />
              </>
            )}
            <strong>Antimicrobiano (1ª e 2ª via):</strong> {viaPreview.antimicrobial.join(", ")}
          </div>
        )}
        <button type="button" className={s.primary} disabled={sending} onClick={submit}>
          {sending ? "Emitindo…" : "Emitir receituário"}
        </button>
      </div>
    </>
  );
}
