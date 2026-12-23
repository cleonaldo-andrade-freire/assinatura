import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClinicShell } from "@/components/clinic/ClinicShell";
import { ReportToolbar } from "@/components/financeiro/ReportToolbar";
import { formatDay, getMonthlyReport, type ReportView } from "@/lib/financialReport";
import { monthLabel, resolveMonth, shiftMonth } from "@/lib/mobileFinance";
import { brDateOnly } from "@/lib/date";
import { formatMoneyDisplay } from "@/lib/money";
import styles from "@/styles/shell.module.css";
import r from "@/components/financeiro/report.module.css";

const money = (v: number) => `R$ ${formatMoneyDisplay(v)}`;

/**
 * Relatório financeiro do mês, em formato de extrato: paciente, data, cada
 * tratamento com o valor, total por paciente e totais do mês. Pensado pra ler
 * na tela, imprimir (ou salvar em PDF) e exportar em CSV.
 */
export default async function RelatorioFinanceiroPage({
  searchParams,
}: {
  searchParams: { mes?: string; ver?: string };
}) {
  const auth = await getClinicAndRole();
  if (!auth) redirect("/login");
  if (auth.role !== "owner") redirect("/dashboard");
  const { clinic, role, userEmail, userName, userAvatarUrl } = auth;

  const currentMonth = brDateOnly().slice(0, 7);
  const month = resolveMonth(searchParams.mes);
  const view: ReportView = searchParams.ver === "lancado" ? "lancado" : "recebido";
  const lancado = view === "lancado";

  const supabase = await createSupabaseServerClient();
  const report = await getMonthlyReport(supabase, clinic.id, month, view, clinic.room_rental_enabled);

  const label = monthLabel(month);
  const csvHref = `/api/clinics/${clinic.id}/financial-report?mes=${month}&ver=${view}`;
  const tabHref = (v: ReportView) => `/dashboard/financeiro/relatorio?mes=${month}&ver=${v}`;
  const revenueTitle = lancado ? "Tratamentos lançados" : "Recebimentos";
  const itemCount = report.groups.reduce((n, g) => n + g.items.length, 0);

  return (
    <ClinicShell
      clinicName={clinic.name}
      clinicLogoUrl={clinic.logo_url}
      campaignsEnabled={clinic.campaigns_enabled}
      title={`Relatório financeiro — ${label}`}
      subtitle={
        lancado
          ? "Produção: tratamentos lançados no mês (pagos ou não) e despesas pagas"
          : "Caixa: o que foi recebido no mês e as despesas pagas"
      }
      role={role}
      userEmail={userEmail}
      userName={userName}
      userAvatarUrl={userAvatarUrl}
      actions={
        <div className={styles.noPrint} style={{ display: "flex", gap: 10 }}>
          <a href={`/dashboard/financeiro?month=${month}`} className={`${styles.btn} ${styles.btnGhost}`}>
            ← Financeiro
          </a>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <ReportToolbar
            month={month}
            maxMonth={currentMonth}
            prevMonth={shiftMonth(month, -1)}
            nextMonth={month < currentMonth ? shiftMonth(month, 1) : null}
            view={view}
            csvHref={csvHref}
          />
          <nav className={`${r.tabs} ${styles.noPrint}`} aria-label="Visão da receita">
            <a href={tabHref("recebido")} className={`${r.tab} ${!lancado ? r.tabActive : ""}`}>
              Recebido no mês
            </a>
            <a href={tabHref("lancado")} className={`${r.tab} ${lancado ? r.tabActive : ""}`}>
              Tratamentos lançados
            </a>
          </nav>
        </div>

        <div className={r.cards}>
          <div className={r.card}>
            <div className={r.cardLabel}>{report.totalPartner > 0 ? "Receita da clínica" : lancado ? "Lançado" : "Recebido"}</div>
            <div className={r.cardValue}>{money(report.totalRevenue)}</div>
            <div className={r.cardHint}>
              {report.totalPartner > 0 ? (
                <>
                  {lancado ? "lançado" : "recebido"} {money(report.totalGross)} − parceiros {money(report.totalPartner)}
                </>
              ) : (
                <>
                  {report.groups.length} {lancado ? "atendimento" : "recebimento"}
                  {report.groups.length === 1 ? "" : "s"} · {itemCount} {itemCount === 1 ? "item" : "itens"}
                </>
              )}
            </div>
          </div>
          {lancado && (
            <div className={r.card}>
              <div className={r.cardLabel}>Ainda em aberto</div>
              <div className={`${r.cardValue} ${report.totalOpen > 0 ? r.danger : ""}`}>{money(report.totalOpen)}</div>
              <div className={r.cardHint}>do que foi lançado no mês</div>
            </div>
          )}
          <div className={r.card}>
            <div className={r.cardLabel}>Despesas pagas</div>
            <div className={`${r.cardValue} ${r.danger}`}>{money(report.totalExpenses)}</div>
            <div className={r.cardHint}>
              {report.expenses.length} despesa{report.expenses.length === 1 ? "" : "s"}
            </div>
          </div>
          <div className={r.card}>
            <div className={r.cardLabel}>Saldo do mês</div>
            <div className={`${r.cardValue} ${report.balance < 0 ? r.danger : ""}`}>{money(report.balance)}</div>
            <div className={r.cardHint}>{lancado ? "lançado − despesas pagas" : "recebido − despesas pagas"}</div>
          </div>
        </div>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <p className={styles.panelHeaderTitle}>
              {revenueTitle} — {label}
            </p>
          </div>
          {report.groups.length === 0 ? (
            <div className={styles.emptyState}>
              {lancado ? "Nenhum tratamento lançado neste mês." : "Nenhum recebimento neste mês."}
            </div>
          ) : (
            <div className={r.scroll}>
              <table className={r.table}>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Paciente</th>
                    <th>Tratamento</th>
                    <th className={r.num}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {report.groups.map((g, gi) => {
                    const rows = g.items.length + (g.items.length > 1 ? 1 : 0);
                    return [
                      ...g.items.map((it, i) => (
                        <tr key={`${gi}-${i}`} className={i === 0 ? r.groupStart : undefined}>
                          {i === 0 && (
                            <>
                              <td rowSpan={rows} className={r.date}>
                                {formatDay(g.day)}
                              </td>
                              <td rowSpan={rows} className={r.name}>
                                {g.name}
                                {g.rental && <div className={r.method}>Locação da sala</div>}
                              </td>
                            </>
                          )}
                          <td>
                            {it.description}
                            {lancado && !it.paid && <span className={r.badgeOpen}>em aberto</span>}
                            {it.paymentMethod && <div className={r.method}>{it.paymentMethod}</div>}
                            {it.partnerAmount > 0 && (
                              <div className={r.method}>
                                parceiro {money(it.partnerAmount)} · clínica {money(it.amount - it.partnerAmount)}
                              </div>
                            )}
                          </td>
                          <td className={r.num}>{money(it.amount)}</td>
                        </tr>
                      )),
                      g.items.length > 1 && (
                        <tr key={`${gi}-t`} className={r.subtotal}>
                          <td>Total</td>
                          <td className={r.num}>{money(g.total)}</td>
                        </tr>
                      ),
                    ];
                  })}
                  {report.totalPartner > 0 && (
                    <>
                      <tr className={r.subtotal}>
                        <td colSpan={3}>{lancado ? "Total lançado (bruto)" : "Total recebido (bruto)"}</td>
                        <td className={r.num}>{money(report.totalGross)}</td>
                      </tr>
                      <tr className={r.subtotal}>
                        <td colSpan={3}>Parte de parceiros</td>
                        <td className={r.num}>− {money(report.totalPartner)}</td>
                      </tr>
                    </>
                  )}
                  <tr className={r.grandTotal}>
                    <td colSpan={3}>
                      {report.totalPartner > 0 ? "Receita da clínica no mês" : lancado ? "Total lançado no mês" : "Total recebido no mês"}
                    </td>
                    <td className={r.num}>{money(report.totalRevenue)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <p className={styles.panelHeaderTitle}>Despesas pagas — {label}</p>
          </div>
          {report.expenses.length === 0 ? (
            <div className={styles.emptyState}>Nenhuma despesa paga neste mês.</div>
          ) : (
            <div className={r.scroll}>
              <table className={r.table}>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Descrição</th>
                    <th>Categoria</th>
                    <th className={r.num}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {report.expenses.map((e, i) => (
                    <tr key={i}>
                      <td className={r.date}>{formatDay(e.day)}</td>
                      <td>
                        {e.description}
                        {e.paymentMethod && <div className={r.method}>{e.paymentMethod}</div>}
                      </td>
                      <td>{e.category ?? "—"}</td>
                      <td className={`${r.num} ${r.danger}`}>{money(e.amount)}</td>
                    </tr>
                  ))}
                  <tr className={r.grandTotal}>
                    <td colSpan={3}>Total de despesas pagas</td>
                    <td className={`${r.num} ${r.danger}`}>{money(report.totalExpenses)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </ClinicShell>
  );
}
