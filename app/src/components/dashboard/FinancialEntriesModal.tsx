"use client";

import { createPortal } from "react-dom";
import { useEscapeToClose } from "@/lib/useEscapeToClose";
import { formatMoneyDisplay } from "@/lib/money";
import { groupReceivedEntries } from "@/lib/mobileFinance";
import uiStyles from "@/components/ui/ui.module.css";
import styles from "@/styles/shell.module.css";

/** Um lançamento pago (receita ou despesa) — `date` é o `paid_at`. */
export type FinancialEntry = {
  id: string;
  date: string;
  description: string;
  /** Paciente/locatário (receita) ou categoria (despesa). */
  detail: string | null;
  paymentMethod: string | null;
  amount: number;
};

const DATE_FMT = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
const money = (v: number) => `R$ ${formatMoneyDisplay(v)}`;

const cardStyle: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 12,
  padding: "12px 14px",
};
const lineStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "baseline",
  gap: 12,
  fontSize: 13.5,
  color: "var(--ink-soft)",
};
const amountStyle: React.CSSProperties = { flexShrink: 0, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };
const nameStyle: React.CSSProperties = { fontWeight: 800, fontSize: 15.5, color: "var(--brand-deep)" };

/**
 * Extrato dos lançamentos de um card do Dashboard — mesmo padrão do app do
 * celular (FinanceCards): receitas em cartões por paciente e dia (nome em
 * destaque, data, cada tratamento com o valor e o total); despesas em cartões
 * com data, descrição e valor. Mais recente primeiro.
 */
export function FinancialEntriesModal({
  open,
  onClose,
  title,
  entries,
  danger = false,
  loading = false,
  emptyText = "Nenhum lançamento no período.",
  footer,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  entries: FinancialEntry[];
  /** Despesas: cartões de data/descrição/valor, valores em vermelho. */
  danger?: boolean;
  loading?: boolean;
  emptyText?: string;
  /** Linha extra abaixo da lista (ex.: total em aberto do paciente). */
  footer?: React.ReactNode;
  /** Botões extras ao lado do "Fechar". */
  actions?: React.ReactNode;
}) {
  useEscapeToClose(onClose, open);
  if (!open || typeof document === "undefined") return null;

  const total = entries.reduce((sum, e) => sum + e.amount, 0);
  const amountColor = danger ? "var(--danger)" : "var(--ink)";

  const receivedGroups = danger
    ? []
    : groupReceivedEntries(
        entries.map((e) => ({
          name: e.detail || "Paciente",
          date: e.date,
          amount: e.amount,
          rental: false,
          items: [{ description: e.description, amount: e.amount }],
        }))
      );
  // Por timestamp, não string — lançamentos podem vir com offsets diferentes.
  const expenses = danger ? [...entries].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()) : [];

  const count = danger ? expenses.length : receivedGroups.length;
  const countLabel = danger
    ? `${count} despesa${count === 1 ? "" : "s"}`
    : `${count} recebimento${count === 1 ? "" : "s"}`;

  return createPortal(
    <div className={uiStyles.overlay} onClick={onClose}>
      <div
        className={uiStyles.dialog}
        style={{ maxWidth: 560, maxHeight: "85vh", display: "flex", flexDirection: "column" }}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className={uiStyles.dialogTitle} style={{ marginBottom: 2 }}>
          {title}
        </h3>
        <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--ink-faint)" }}>
          {countLabel} · <span style={{ color: amountColor, fontWeight: 600 }}>{money(total)}</span>
        </p>

        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, paddingRight: 2 }}>
          {loading ? (
            <div className={styles.emptyState}>Carregando…</div>
          ) : count === 0 ? (
            <div className={styles.emptyState}>{emptyText}</div>
          ) : danger ? (
            expenses.map((e) => (
              <div key={e.id} style={cardStyle}>
                <div style={{ fontSize: 12.5, color: "var(--ink-faint)" }}>{DATE_FMT.format(new Date(e.date))}</div>
                <div style={{ ...lineStyle, marginTop: 2 }}>
                  <span style={{ fontWeight: 700, fontSize: 14.5, color: "var(--ink)" }}>{e.description}</span>
                  <span style={{ ...amountStyle, fontWeight: 700, color: amountColor }}>{money(e.amount)}</span>
                </div>
              </div>
            ))
          ) : (
            receivedGroups.map((g, i) => (
              <div key={`${g.name}-${g.date}-${i}`} style={cardStyle}>
                <div style={nameStyle}>{g.name}</div>
                <div style={{ fontSize: 12.5, color: "var(--ink-faint)" }}>{DATE_FMT.format(new Date(g.date))}</div>
                <div
                  style={{
                    marginTop: 8,
                    paddingTop: 8,
                    borderTop: "1px dashed var(--line)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  {g.items.map((it, j) => (
                    <div key={j} style={lineStyle}>
                      <span>{it.description}</span>
                      <span style={amountStyle}>{money(it.amount)}</span>
                    </div>
                  ))}
                  <div style={{ ...lineStyle, marginTop: 2, fontWeight: 700, color: "var(--ink)" }}>
                    <span>Total</span>
                    <span style={amountStyle}>{money(g.amount)}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {footer && <div style={{ marginTop: 12 }}>{footer}</div>}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
          {actions}
          <button type="button" onClick={onClose} className={`${styles.btn} ${styles.btnGhost}`}>
            Fechar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
