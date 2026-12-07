"use client";

import { useRouter } from "next/navigation";
import styles from "@/styles/shell.module.css";
import report from "./report.module.css";

/** Escolha do mês (‹ mês ›), Imprimir/PDF e Exportar CSV do relatório financeiro. */
export function ReportToolbar({
  month,
  maxMonth,
  prevMonth,
  nextMonth,
  view,
  csvHref,
}: {
  month: string;
  maxMonth: string;
  prevMonth: string;
  nextMonth: string | null;
  view: string;
  csvHref: string;
}) {
  const router = useRouter();
  const go = (m: string) => router.push(`/dashboard/financeiro/relatorio?mes=${m}&ver=${view}`);

  return (
    <div className={`${report.toolbar} ${styles.noPrint}`}>
      <div className={report.monthNav}>
        <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => go(prevMonth)} aria-label="Mês anterior">
          ‹
        </button>
        <input
          type="month"
          className={report.monthInput}
          value={month}
          max={maxMonth}
          onChange={(e) => {
            if (/^\d{4}-\d{2}$/.test(e.target.value)) go(e.target.value);
          }}
          aria-label="Mês do relatório"
        />
        <button
          type="button"
          className={`${styles.btn} ${styles.btnGhost}`}
          onClick={() => nextMonth && go(nextMonth)}
          disabled={!nextMonth}
          aria-label="Próximo mês"
        >
          ›
        </button>
      </div>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => window.print()}>
        Imprimir / PDF
      </button>
      <a href={csvHref} className={`${styles.btn} ${styles.btnGhost}`}>
        Exportar CSV
      </a>
    </div>
  );
}
