"use client";

import { useEffect, useState } from "react";
import { formatMoneyDisplay } from "@/lib/money";
import { monthLabel, percentChange, shiftMonth, type MonthFinance } from "@/lib/mobileFinance";
import { BottomSheet } from "./BottomSheet";
import s from "./mobileApp.module.css";

const HIDE_KEY = "m:hideValues";

function money(v: number, hidden: boolean) {
  return hidden ? "R$ •••••" : `R$ ${formatMoneyDisplay(v)}`;
}

function Change({ current, previous }: { current: number; previous: number }) {
  const pct = percentChange(current, previous);
  if (pct === null) return <p className={s.cardHint}>sem comparação com o mês anterior</p>;
  return (
    <p className={`${s.cardHint} ${pct >= 0 ? s.up : s.down}`}>
      {pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}% vs. mês anterior
    </p>
  );
}

/**
 * Resumo financeiro do mês. O botão de olho esconde os valores (útil com o
 * celular na mão do paciente) e a escolha fica salva no aparelho.
 */
export function FinanceCards({
  finance,
  previous,
  isCurrentMonth,
}: {
  finance: MonthFinance;
  previous: { received: number; balance: number };
  isCurrentMonth: boolean;
}) {
  const [hidden, setHidden] = useState(false);
  const [showReceived, setShowReceived] = useState<"mes" | "dia" | null>(null);
  const [showPayable, setShowPayable] = useState(false);
  const [showPaid, setShowPaid] = useState(false);

  // Receita de hoje = recebidos do mês atual cuja data (Brasília) é hoje.
  const todayKey = DAY_KEY_FMT.format(new Date());
  const todayEntries = isCurrentMonth ? finance.receivedEntries.filter((e) => DAY_KEY_FMT.format(new Date(e.date)) === todayKey) : [];
  const todayTotal = todayEntries.reduce((sum, e) => sum + e.amount, 0);
  const sheetEntries = showReceived === "dia" ? todayEntries : finance.receivedEntries;
  const sheetTotal = showReceived === "dia" ? todayTotal : finance.received;
  useEffect(() => setHidden(localStorage.getItem(HIDE_KEY) === "1"), []);
  function toggle() {
    setHidden((h) => {
      localStorage.setItem(HIDE_KEY, h ? "0" : "1");
      return !h;
    });
  }

  return (
    <>
      <div className={s.monthNav}>
        <a href={`/m?mes=${shiftMonth(finance.month, -1)}`} aria-label="Mês anterior">
          ‹
        </a>
        <span className={s.monthTitle}>
          {monthLabel(finance.month)}
          <button type="button" className={s.eyeBtn} onClick={toggle} aria-label={hidden ? "Mostrar valores" : "Esconder valores"}>
            {hidden ? "🙈" : "👁️"}
          </button>
        </span>
        {isCurrentMonth ? (
          <span className="disabled" aria-hidden="true" style={{ opacity: 0.35, minWidth: 44, minHeight: 44, display: "grid", placeItems: "center", borderRadius: 12, background: "var(--surface)", border: "1px solid var(--line)", fontSize: 20 }}>
            ›
          </span>
        ) : (
          <a href={`/m?mes=${shiftMonth(finance.month, 1)}`} aria-label="Próximo mês">
            ›
          </a>
        )}
      </div>

      {isCurrentMonth && (
        <button type="button" className={`${s.card} ${s.cardButton}`} onClick={() => setShowReceived("dia")} aria-label="Ver recebidos de hoje">
          <p className={s.cardLabel}>
            Receita de hoje <span aria-hidden="true">›</span>
          </p>
          <p className={s.cardValue} style={{ color: "var(--brand-deeper)" }}>
            {money(todayTotal, hidden)}
          </p>
          <p className={s.cardHint}>
            {todayEntries.length === 0
              ? "nenhum recebimento ainda hoje"
              : todayEntries.length === 1
                ? "1 recebimento hoje"
                : `${todayEntries.length} recebimentos hoje`}
          </p>
        </button>
      )}

      <div className={s.card}>
        <p className={s.cardLabel}>Saldo do mês</p>
        <p className={s.cardValue} style={{ color: finance.balance < 0 ? "var(--danger)" : undefined }}>
          {money(finance.balance, hidden)}
        </p>
        <Change current={finance.balance} previous={previous.balance} />
      </div>

      <div className={s.grid2}>
        <button type="button" className={`${s.card} ${s.cardButton}`} onClick={() => setShowReceived("mes")} aria-label="Ver recebidos do mês">
          <p className={s.cardLabel}>
            Recebido <span aria-hidden="true">›</span>
          </p>
          <p className={s.cardValue} style={{ fontSize: 20 }}>
            {money(finance.received, hidden)}
          </p>
          <Change current={finance.received} previous={previous.received} />
        </button>
        <button type="button" className={`${s.card} ${s.cardButton}`} onClick={() => setShowPaid(true)} aria-label="Ver despesas pagas do mês">
          <p className={s.cardLabel}>
            Despesas pagas <span aria-hidden="true">›</span>
          </p>
          <p className={s.cardValue} style={{ fontSize: 20, color: "var(--danger)" }}>
            {money(finance.expensesPaid, hidden)}
          </p>
          <p className={s.cardHint}>
            {finance.paidExpenseEntries.length} despesa{finance.paidExpenseEntries.length === 1 ? "" : "s"} no mês
          </p>
        </button>
      </div>

      <div className={s.grid2}>
        <div className={s.card}>
          <p className={s.cardLabel}>A receber</p>
          <p className={s.cardValue} style={{ fontSize: 20 }}>
            {money(finance.receivable, hidden)}
          </p>
          <p className={s.cardHint}>
            {finance.receivableCount} débito{finance.receivableCount === 1 ? "" : "s"} de pacientes em aberto
          </p>
        </div>
        <button type="button" className={`${s.card} ${s.cardButton}`} onClick={() => setShowPayable(true)} aria-label="Ver contas a pagar">
          <p className={s.cardLabel}>
            A pagar <span aria-hidden="true">›</span>
          </p>
          <p className={s.cardValue} style={{ fontSize: 20, color: "var(--danger)" }}>
            {money(finance.payable, hidden)}
          </p>
          <p className={`${s.cardHint} ${finance.overdueCount > 0 ? s.down : ""}`}>
            {finance.overdueCount > 0
              ? `${finance.overdueCount} conta${finance.overdueCount === 1 ? "" : "s"} em atraso`
              : `${finance.payableCount} conta${finance.payableCount === 1 ? "" : "s"} até o fim do mês`}
          </p>
        </button>
      </div>

      <BottomSheet open={showReceived !== null} onClose={() => setShowReceived(null)}>
        <p style={{ fontWeight: 700, fontSize: 17, margin: "0 0 2px" }}>
          {showReceived === "dia" ? `Recebidos hoje — ${DATE_FMT.format(new Date())}` : `Recebidos — ${monthLabel(finance.month)}`}
        </p>
        <p className={s.cardHint} style={{ margin: "0 0 12px" }}>
          {sheetEntries.length} recebimento{sheetEntries.length === 1 ? "" : "s"} · {money(sheetTotal, hidden)}
        </p>
        {sheetEntries.length === 0 ? (
          <p className={s.empty}>{showReceived === "dia" ? "Nada recebido hoje." : "Nada recebido neste mês."}</p>
        ) : (
          <div className={s.receivedList}>
            {sheetEntries.map((e, i) => (
              <div key={`${e.name}-${e.date}-${i}`} className={s.receivedItem}>
                <span className={s.receivedName}>{e.name}</span>
                <span className={s.rowSub}>{DATE_FMT.format(new Date(e.date))}</span>
                <div className={s.receivedLines}>
                  {e.items.map((it, j) => (
                    <div key={j} className={s.receivedLine}>
                      <span>{it.description}</span>
                      <span className={s.receivedAmount}>{money(it.amount, hidden)}</span>
                    </div>
                  ))}
                  <div className={`${s.receivedLine} ${s.receivedTotal}`}>
                    <span>Total</span>
                    <span className={s.receivedAmount}>{money(e.amount, hidden)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <button type="button" className={s.secondary} style={{ marginTop: 14 }} onClick={() => setShowReceived(null)}>
          Fechar
        </button>
      </BottomSheet>

      <BottomSheet open={showPaid} onClose={() => setShowPaid(false)}>
        <p style={{ fontWeight: 700, fontSize: 17, margin: "0 0 2px" }}>Despesas pagas — {monthLabel(finance.month)}</p>
        <p className={s.cardHint} style={{ margin: "0 0 12px" }}>
          {finance.paidExpenseEntries.length} despesa{finance.paidExpenseEntries.length === 1 ? "" : "s"} ·{" "}
          <span style={{ color: "var(--danger)", fontWeight: 600 }}>{money(finance.expensesPaid, hidden)}</span>
        </p>
        {finance.paidExpenseEntries.length === 0 ? (
          <p className={s.empty}>Nenhuma despesa paga neste mês.</p>
        ) : (
          <div className={s.receivedList}>
            {finance.paidExpenseEntries.map((e, i) => (
              <div key={`${e.date}-${i}`} className={s.receivedItem}>
                <div className={s.receivedLine} style={{ fontSize: 13 }}>
                  <span>
                    {DATE_FMT.format(new Date(e.date))}
                    {e.category && ` · ${e.category}`}
                  </span>
                </div>
                <div className={s.receivedLine} style={{ marginTop: 2 }}>
                  <span className={s.receivedName} style={{ fontSize: 15 }}>
                    {e.description}
                  </span>
                  <span className={s.receivedAmount} style={{ fontWeight: 700, color: "var(--danger)" }}>
                    {money(e.amount, hidden)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
        <button type="button" className={s.secondary} style={{ marginTop: 14 }} onClick={() => setShowPaid(false)}>
          Fechar
        </button>
      </BottomSheet>

      <BottomSheet open={showPayable} onClose={() => setShowPayable(false)}>
        <p style={{ fontWeight: 700, fontSize: 17, margin: "0 0 2px" }}>A pagar — até o fim de {monthLabel(finance.month).toLowerCase()}</p>
        <p className={s.cardHint} style={{ margin: "0 0 12px" }}>
          {finance.payableCount} conta{finance.payableCount === 1 ? "" : "s"} · {money(finance.payable, hidden)}
          {finance.overdueCount > 0 && ` · ${finance.overdueCount} em atraso`}
        </p>
        {finance.payableEntries.length === 0 ? (
          <p className={s.empty}>Nenhuma conta a pagar.</p>
        ) : (
          <div className={s.receivedList}>
            {finance.payableEntries.map((e, i) => (
              <div key={`${e.dueDate}-${i}`} className={s.receivedItem}>
                <div className={s.receivedLine} style={{ fontSize: 13 }}>
                  <span style={{ color: e.overdue ? "var(--danger)" : undefined, fontWeight: e.overdue ? 700 : undefined }}>
                    {formatDueDate(e.dueDate)}
                    {e.overdue && " · em atraso"}
                  </span>
                </div>
                <div className={s.receivedLine} style={{ marginTop: 2 }}>
                  <span className={s.receivedName} style={{ fontSize: 15 }}>
                    {e.description}
                  </span>
                  <span className={s.receivedAmount} style={{ fontWeight: 700, color: "var(--ink)" }}>
                    {money(e.amount, hidden)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
        <button type="button" className={s.secondary} style={{ marginTop: 14 }} onClick={() => setShowPayable(false)}>
          Fechar
        </button>
      </BottomSheet>
    </>
  );
}

/** "2026-12-10" → "10/12/2026" (data pura, sem fuso). */
function formatDueDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

const DAY_KEY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
const DATE_FMT = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
