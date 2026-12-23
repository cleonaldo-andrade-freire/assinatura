"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Pagination } from "@/components/ui/Pagination";
import { ToastStack, useToasts } from "@/components/ui/Toast";
import { FinalizeTreatmentModal } from "@/components/treatments/FinalizeTreatmentModal";
import { TreatmentDetailModal } from "@/components/treatments/TreatmentDetailModal";
import { NewTreatmentModal } from "@/components/treatments/NewTreatmentModal";
import { RegisterVisitModal } from "@/components/treatments/RegisterVisitModal";
import { formatMoneyDisplay } from "@/lib/money";
import { formatTimestampBR } from "@/lib/date";
import type { Treatment } from "@/lib/database.types";
import styles from "@/styles/shell.module.css";
import tp from "./treatments.module.css";

function FinalizeIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 12.5l2.5 2.5L16 9.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m2 0v13a1 1 0 01-1 1H8a1 1 0 01-1-1V7h10z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M10 11v6M14 11v6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function TreatmentsPanel({
  clinicId,
  patientId,
  initialTreatments,
  page,
  totalPages,
  count,
  showFinalized,
  startAppointmentId,
  toggleShowFinalizedHref,
}: {
  clinicId: string;
  patientId: string;
  initialTreatments: Treatment[];
  page: number;
  totalPages: number;
  count: number;
  showFinalized: boolean;
  /** Veio do "Iniciar atendimento" da agenda: abre o "Registrar atendimento" já vinculado a este agendamento. */
  startAppointmentId?: string | null;
  toggleShowFinalizedHref: string;
}) {
  const router = useRouter();

  // Função criada aqui dentro (não recebida via prop) de propósito — passar
  // uma função de um Server Component pra um Client Component quebra a
  // serialização do RSC ("Functions cannot be passed directly to Client
  // Components").
  function hrefFor(p: number) {
    const params = new URLSearchParams();
    params.set("tpPage", String(p));
    if (showFinalized) params.set("tpShowFinalized", "1");
    params.set("tab", "tratamentos");
    return `/dashboard/pacientes/${patientId}?${params.toString()}`;
  }
  const [treatments, setTreatments] = useState(initialTreatments);
  useEffect(() => {
    setTreatments(initialTreatments);
    setSelected(new Set());
  }, [initialTreatments]);

  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [detailTreatment, setDetailTreatment] = useState<Treatment | null>(null);
  const [newTreatmentOpen, setNewTreatmentOpen] = useState(false);
  const [registerVisitOpen, setRegisterVisitOpen] = useState(false);
  const [visitAppointmentId, setVisitAppointmentId] = useState<string | null>(null);

  // Chegou pelo "Iniciar atendimento": abre o modal vinculado ao agendamento
  // e tira o parâmetro da URL, pra um F5 não reabrir. Se fechar sem salvar,
  // o servidor ainda acha o agendamento "em atendimento" no próximo registro.
  useEffect(() => {
    if (!startAppointmentId) return;
    setVisitAppointmentId(startAppointmentId);
    setRegisterVisitOpen(true);
    router.replace(`/dashboard/pacientes/${patientId}?tab=tratamentos`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAppointmentId]);

  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[] | null>(null);
  const [deletingIds, setDeletingIds] = useState(false);

  const [finalizeIds, setFinalizeIds] = useState<string[] | null>(null);
  const { toasts, push, dismiss } = useToasts();

  const finalizeTargets = finalizeIds ? treatments.filter((t) => finalizeIds.includes(t.id)) : [];

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleDelete(ids: string[]) {
    setDeletingIds(true);
    try {
      const results = await Promise.all(
        ids.map((id) => fetch(`/api/clinics/${clinicId}/treatments/${id}`, { method: "DELETE" }).then((res) => ({ id, ok: res.ok })))
      );
      const succeededIds = results.filter((r) => r.ok).map((r) => r.id);
      const failed = results.length - succeededIds.length;

      if (succeededIds.length > 0) {
        setTreatments((prev) => prev.filter((t) => !succeededIds.includes(t.id)));
        setSelected((prev) => {
          const next = new Set(prev);
          succeededIds.forEach((id) => next.delete(id));
          return next;
        });
      }
      if (failed > 0) {
        push(failed === results.length ? "Falha ao excluir. Tenta de novo." : `${failed} tratamento(s) não foram excluídos.`);
      } else {
        push(succeededIds.length === 1 ? "Tratamento excluído." : `${succeededIds.length} tratamentos excluídos.`, "success");
      }
      setConfirmDeleteIds(null);
      router.refresh();
    } finally {
      setDeletingIds(false);
    }
  }

  async function handleFinalizeConfirm(finalizedAt: string, evolutionText: string, notifyPatient: boolean) {
    if (!finalizeIds) return;
    const res = await fetch(`/api/clinics/${clinicId}/treatments/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: finalizeIds, finalized_at: finalizedAt, evolution_text: evolutionText, notify_patient: notifyPatient }),
    });
    if (!res.ok) {
      push("Falha ao finalizar. Tenta de novo.");
      return;
    }
    const data = await res.json();
    const updated = new Map((data.treatments as Treatment[]).map((t) => [t.id, t]));
    setTreatments((prev) => prev.map((t) => updated.get(t.id) ?? t));
    setSelected((prev) => {
      const next = new Set(prev);
      finalizeIds.forEach((id) => next.delete(id));
      return next;
    });
    push(`${finalizeIds.length === 1 ? "Tratamento finalizado" : `${finalizeIds.length} tratamentos finalizados`}.`, "success");
    setFinalizeIds(null);
    router.refresh();
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => setRegisterVisitOpen(true)} className={`${styles.btn} ${styles.btnPrimary}`}>
            Registrar atendimento
          </button>
          <button type="button" onClick={() => setNewTreatmentOpen(true)} className={`${styles.btn} ${styles.btnGhost}`}>
            + Novo tratamento
          </button>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={showFinalized}
            onChange={() => router.push(toggleShowFinalizedHref)}
            style={{ width: 18, height: 18, accentColor: "var(--brand)" }}
          />
          Mostrar finalizados
        </label>
      </div>

      {treatments.length === 0 ? (
        <div className={styles.emptyState}>
          {showFinalized ? "Nenhum tratamento cadastrado ainda." : "Nenhum tratamento em aberto — adicione um ou aprove um orçamento pra gerar tratamentos aqui."}
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {treatments.map((t) => {
              const subtitleParts = [
                t.price_table_name,
                t.status === "finalizado" && t.finalized_at ? `finalizado em ${formatTimestampBR(t.finalized_at)}` : null,
                t.partner_id && t.clinic_amount != null ? `parceria · clínica R$ ${formatMoneyDisplay(Number(t.clinic_amount))}${t.partner_transfer_done_at ? " · repasse feito" : ""}` : null,
              ].filter(
                Boolean
              );
              return (
                <div key={t.id} className={tp.row}>
                  {t.status === "aberto" ? (
                    <input
                      type="checkbox"
                      checked={selected.has(t.id)}
                      onChange={() => toggleSelected(t.id)}
                      style={{ width: 18, height: 18, accentColor: "var(--brand)", flexShrink: 0 }}
                    />
                  ) : (
                    <span style={{ width: 18, flexShrink: 0 }} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <button type="button" className={tp.name} onClick={() => setDetailTreatment(t)}>
                      {t.tooth_region ? `${t.tooth_region} — ` : ""}
                      {t.treatment_name}
                    </button>
                    {subtitleParts.length > 0 && <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>{subtitleParts.join(" — ")}</div>}
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{formatMoneyDisplay(t.price)}</div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {t.status === "aberto" ? (
                      <button
                        type="button"
                        onClick={() => setFinalizeIds([t.id])}
                        className={styles.iconActionBtn}
                        title="Finalizar tratamento"
                        aria-label="Finalizar tratamento"
                      >
                        <FinalizeIcon />
                      </button>
                    ) : (
                      <span className={`${styles.statusDot} ${styles.statusOk}`}>Finalizado</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteIds([t.id])}
                      className={styles.iconActionBtn}
                      title="Excluir tratamento"
                      aria-label="Excluir tratamento"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <Pagination page={page} totalPages={totalPages} count={count} itemLabel="tratamento" hrefFor={hrefFor} />
        </>
      )}

      {selected.size > 0 && (
        <div className={tp.bulkBar}>
          <span>
            {selected.size} tratamento{selected.size === 1 ? "" : "s"} selecionado{selected.size === 1 ? "" : "s"}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => setConfirmDeleteIds(Array.from(selected))}
              className={`${styles.btn} ${styles.btnGhost}`}
              style={{ color: "var(--danger)" }}
            >
              Excluir
            </button>
            <button type="button" onClick={() => setFinalizeIds(Array.from(selected))} className={`${styles.btn} ${styles.btnPrimary}`}>
              Finalizar
            </button>
          </div>
        </div>
      )}

      <NewTreatmentModal
        open={newTreatmentOpen}
        onClose={() => setNewTreatmentOpen(false)}
        clinicId={clinicId}
        patientId={patientId}
        onCreated={(created) => setTreatments((prev) => [created, ...prev])}
      />

      <RegisterVisitModal
        open={registerVisitOpen}
        onClose={() => {
          setRegisterVisitOpen(false);
          setVisitAppointmentId(null);
        }}
        clinicId={clinicId}
        patientId={patientId}
        appointmentId={visitAppointmentId}
        initialSelectedIds={Array.from(selected)}
        onSaved={(message) => {
          push(message, "success");
          setSelected(new Set());
          router.refresh();
        }}
      />

      <TreatmentDetailModal
        open={detailTreatment !== null}
        onClose={() => setDetailTreatment(null)}
        clinicId={clinicId}
        treatment={detailTreatment}
        onSaved={(updated) => {
          setTreatments((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          setDetailTreatment(updated);
        }}
      />

      <FinalizeTreatmentModal
        open={finalizeIds !== null}
        onClose={() => setFinalizeIds(null)}
        onConfirm={handleFinalizeConfirm}
        treatments={finalizeTargets}
      />

      <ConfirmDialog
        open={confirmDeleteIds !== null}
        title={confirmDeleteIds && confirmDeleteIds.length > 1 ? `Excluir ${confirmDeleteIds.length} tratamentos` : "Excluir tratamento"}
        message="Isso remove o(s) tratamento(s) da ficha do paciente. O orçamento que gerou eles não é afetado."
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        danger
        loading={deletingIds}
        onConfirm={() => confirmDeleteIds && handleDelete(confirmDeleteIds)}
        onCancel={() => setConfirmDeleteIds(null)}
      />
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
