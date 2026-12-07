"use client";

import { useEffect, useState } from "react";
import { FinancialEntriesModal, type FinancialEntry } from "@/components/dashboard/FinancialEntriesModal";
import { formatMoneyDisplay } from "@/lib/money";
import type { Lead } from "@/lib/database.types";
import styles from "@/styles/shell.module.css";

interface Revenue {
  patientName: string;
  entries: FinancialEntry[];
  openTotal: number;
  openCount: number;
}

/**
 * Quanto um lead convertido rendeu: o extrato de receitas do paciente (mesmo
 * modal dos cards do dashboard — nome, data, tratamentos com valor e total) e,
 * embaixo, o que ainda está em aberto. "Ver conversa" abre o detalhe do lead.
 */
export function LeadRevenueModal({
  clinicId,
  lead,
  onClose,
  onOpenConversation,
}: {
  clinicId: string;
  lead: Lead;
  onClose: () => void;
  onOpenConversation: () => void;
}) {
  const [data, setData] = useState<Revenue | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/clinics/${clinicId}/leads/${lead.id}/revenue`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Revenue) => !cancelled && setData(d))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [clinicId, lead.id]);

  const name = data?.patientName ?? lead.patient_name ?? "Paciente";

  return (
    <FinancialEntriesModal
      open
      onClose={onClose}
      title={`Quanto rendeu — ${name}`}
      entries={data?.entries ?? []}
      loading={!data && !error}
      emptyText={error ? "Não foi possível carregar os valores." : "Nenhum pagamento recebido deste paciente ainda."}
      footer={
        data && data.openCount > 0 ? (
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--ink-soft)" }}>
            Em aberto: <strong style={{ color: "var(--ink)" }}>R$ {formatMoneyDisplay(data.openTotal)}</strong> ({data.openCount}{" "}
            tratamento{data.openCount === 1 ? "" : "s"} ainda não pago{data.openCount === 1 ? "" : "s"})
          </p>
        ) : null
      }
      actions={
        <button type="button" onClick={onOpenConversation} className={`${styles.btn} ${styles.btnGhost}`}>
          Ver conversa
        </button>
      }
    />
  );
}
