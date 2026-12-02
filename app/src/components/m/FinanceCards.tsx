"use client";

import { useEffect, useState } from "react";
import { formatMoneyDisplay } from "@/lib/money";
import { monthLabel, percentChange, shiftMonth, type MonthFinance } from "@/lib/mobileFinance";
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

      <div className={s.card}>
        <p className={s.cardLabel}>Saldo do mês</p>
        <p className={s.cardValue} style={{ color: finance.balance < 0 ? "var(--danger)" : undefined }}>
          {money(finance.balance, hidden)}
        </p>
        <Change current={finance.balance} previous={previous.balance} />
      </div>

      <div className={s.grid2}>
        <div className={s.card}>
          <p className={s.cardLabel}>Recebido</p>
          <p className={s.cardValue} style={{ fontSize: 20 }}>
            {money(finance.received, hidden)}
          </p>
          <Change current={finance.received} previous={previous.received} />
        </div>
        <div className={s.card}>
          <p className={s.cardLabel}>Despesas pagas</p>
          <p className={s.cardValue} style={{ fontSize: 20 }}>
            {money(finance.expensesPaid, hidden)}
          </p>
        </div>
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
        <div className={s.card}>
          <p className={s.cardLabel}>A pagar</p>
          <p className={s.cardValue} style={{ fontSize: 20 }}>
            {money(finance.payable, hidden)}
          </p>
          <p className={`${s.cardHint} ${finance.overdueCount > 0 ? s.down : ""}`}>
            {finance.overdueCount > 0
              ? `${finance.overdueCount} conta${finance.overdueCount === 1 ? "" : "s"} em atraso`
              : `${finance.payableCount} conta${finance.payableCount === 1 ? "" : "s"} até o fim do mês`}
          </p>
        </div>
      </div>
    </>
  );
}
