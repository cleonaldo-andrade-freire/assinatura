import type { SupabaseClient } from "@supabase/supabase-js";
import { firstOfNextMonth } from "@/lib/date";
import { formatMoneyDisplay } from "@/lib/money";

/**
 * Relatório financeiro de UM mês, no formato de extrato: cada paciente num
 * dia, os tratamentos com o valor de cada um e o total; depois as despesas
 * pagas; no fim, recebido − despesas = saldo.
 *
 * Duas visões da receita:
 *  - "recebido" (caixa): débitos PAGOS no mês (paid_at) + aluguel da sala pago
 *    no mês — mesma régua do dashboard e do app do celular;
 *  - "lancado" (produção): débitos LANÇADOS no mês (created_at), pagos ou não —
 *    mesma régua do gráfico de 12 meses do Financeiro (view financial_monthly).
 * Despesas entram sempre por paid_at (o que saiu do caixa no mês).
 */
export type ReportView = "recebido" | "lancado";

export interface ReportItem {
  description: string;
  amount: number;
  /** Visão "lancado": o débito já foi pago? */
  paid: boolean;
  paymentMethod: string | null;
  /** Parceria: parte do parceiro dentro do valor (0 sem parceria). */
  partnerAmount: number;
}

export interface ReportGroup {
  name: string;
  /** "AAAA-MM-DD" no fuso de São Paulo. */
  day: string;
  rental: boolean;
  items: ReportItem[];
  total: number;
}

export interface ReportExpense {
  day: string;
  description: string;
  category: string | null;
  paymentMethod: string | null;
  amount: number;
}

export interface MonthlyReport {
  month: string;
  view: ReportView;
  groups: ReportGroup[];
  expenses: ReportExpense[];
  totalRevenue: number;
  /** Visão "lancado": quanto do lançado ainda está em aberto. */
  totalOpen: number;
  /** Bruto recebido/lançado (o que o paciente pagou) e a parte de parceiros. */
  totalGross: number;
  totalPartner: number;
  totalExpenses: number;
  balance: number;
}

/** Linha de receita crua, antes de agrupar. `at` é um timestamp ISO. */
export interface RevenueRow {
  name: string;
  at: string;
  rental: boolean;
  description: string;
  amount: number;
  paid: boolean;
  paymentMethod: string | null;
  /** Parte do parceiro dentro de `amount` (opcional, 0 sem parceria). */
  partnerAmount?: number;
}

export interface ExpenseRow {
  paid_at: string;
  description: string;
  category: string | null;
  payment_method: string | null;
  amount: number;
}

const DAY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/** Dia de calendário (São Paulo) de um timestamp ou de uma data pura. */
export function brDay(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return DAY_FMT.format(new Date(value));
}

/**
 * Agrupa por pagador + dia, em ordem cronológica (é um relatório do mês, se lê
 * do dia 1 pro dia 31), e dentro do dia por nome.
 */
export function buildMonthlyReport(
  month: string,
  view: ReportView,
  revenue: RevenueRow[],
  expenseRows: ExpenseRow[]
): MonthlyReport {
  const map = new Map<string, ReportGroup>();
  for (const r of revenue) {
    const day = brDay(r.at);
    const key = `${r.rental ? "r" : "p"}|${r.name}|${day}`;
    let g = map.get(key);
    if (!g) {
      g = { name: r.name, day, rental: r.rental, items: [], total: 0 };
      map.set(key, g);
    }
    g.items.push({ description: r.description, amount: r.amount, paid: r.paid, paymentMethod: r.paymentMethod, partnerAmount: r.partnerAmount ?? 0 });
    g.total += r.amount;
  }
  const groups = [...map.values()].sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name, "pt-BR"));

  const expenses: ReportExpense[] = expenseRows
    .map((e) => ({
      day: brDay(e.paid_at),
      description: e.description || "Despesa",
      category: e.category,
      paymentMethod: e.payment_method,
      amount: Number(e.amount),
    }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.description.localeCompare(b.description, "pt-BR"));

  // Receita = parte da clínica (o bruto menos o que é do parceiro).
  const totalGross = revenue.reduce((s, r) => s + r.amount, 0);
  const totalPartner = revenue.reduce((s, r) => s + (r.partnerAmount ?? 0), 0);
  const totalRevenue = totalGross - totalPartner;
  const totalOpen = revenue.filter((r) => !r.paid).reduce((s, r) => s + r.amount, 0);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  return {
    month,
    view,
    groups,
    expenses,
    totalRevenue,
    totalOpen,
    totalGross,
    totalPartner,
    totalExpenses,
    balance: totalRevenue - totalExpenses,
  };
}

/** Nome de uma relação embutida do Supabase — pode vir objeto ou array. */
function embeddedName(rel: unknown): string | null {
  const row = Array.isArray(rel) ? rel[0] : rel;
  return (row as { name?: string } | null)?.name ?? null;
}

/** Início/fim do mês como instantes de São Paulo — paid_at/created_at são timestamptz. */
function monthRange(month: string): { start: string; end: string } {
  const start = new Date(`${month}-01T00:00:00-03:00`).toISOString();
  const end = new Date(`${firstOfNextMonth(`${month}-01`)}T00:00:00-03:00`).toISOString();
  return { start, end };
}

export async function getMonthlyReport(
  supabase: SupabaseClient,
  clinicId: string,
  month: string,
  view: ReportView,
  roomRental: boolean
): Promise<MonthlyReport> {
  const { start, end } = monthRange(month);
  const dateCol = view === "recebido" ? "paid_at" : "created_at";

  let debitsQuery = supabase
    .from("treatment_debits")
    .select("amount, clinic_amount, status, paid_at, created_at, description, payment_method, patients(name)")
    .eq("clinic_id", clinicId)
    .gte(dateCol, start)
    .lt(dateCol, end)
    .order(dateCol, { ascending: true });
  if (view === "recebido") debitsQuery = debitsQuery.eq("status", "pago");

  const [debits, rentals, expenses] = await Promise.all([
    debitsQuery,
    // Aluguel da sala só na visão de caixa — a produção da clínica é dos pacientes.
    roomRental && view === "recebido"
      ? supabase
          .from("room_rentals")
          .select("amount, paid_at, payment_method, rental_date, room_tenants(name)")
          .eq("clinic_id", clinicId)
          .eq("status", "agendada")
          .gte("paid_at", start)
          .lt("paid_at", end)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    supabase
      .from("expenses")
      .select("paid_at, description, category, payment_method, amount")
      .eq("clinic_id", clinicId)
      .eq("status", "pago")
      .gte("paid_at", start)
      .lt("paid_at", end),
  ]);

  const revenue: RevenueRow[] = [
    ...((debits.data ?? []) as Record<string, unknown>[]).map((d) => ({
      name: embeddedName(d.patients) ?? "Paciente",
      at: (view === "recebido" ? d.paid_at : d.created_at) as string,
      rental: false,
      description: (d.description as string) || "Tratamento",
      amount: Number(d.amount),
      paid: d.status === "pago",
      paymentMethod: (d.payment_method as string | null) ?? null,
      partnerAmount: d.clinic_amount == null ? 0 : Math.max(0, Number(d.amount) - Number(d.clinic_amount)),
    })),
    ...((rentals.data ?? []) as Record<string, unknown>[]).map((r) => ({
      name: embeddedName(r.room_tenants) ?? "Locatário",
      at: r.paid_at as string,
      rental: true,
      description: `Aluguel da sala (uso em ${formatDay(r.rental_date as string)})`,
      amount: Number(r.amount),
      paid: true,
      paymentMethod: (r.payment_method as string | null) ?? null,
    })),
  ];

  return buildMonthlyReport(month, view, revenue, (expenses.data as ExpenseRow[]) ?? []);
}

/** "AAAA-MM-DD" → "dd/mm/aaaa", sem passar por Date (data de calendário não tem fuso). */
export function formatDay(day: string): string {
  const [y, m, d] = day.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function csvField(value: string): string {
  if (/[;"\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/**
 * CSV no formato do Excel pt-BR (separador `;`, decimal com vírgula, BOM):
 * uma linha por tratamento/despesa, com uma linha de total por paciente/dia e
 * os totais gerais no fim — abre pronto pra imprimir ou mandar pro contador.
 */
export function monthlyReportCsv(report: MonthlyReport): string {
  const money = (v: number) => formatMoneyDisplay(v);
  const lancado = report.view === "lancado";
  const header = lancado
    ? ["Tipo", "Data", "Paciente / Fornecedor", "Descrição", "Situação", "Forma de pagamento", "Valor", "Parte do parceiro"]
    : ["Tipo", "Data", "Paciente / Fornecedor", "Descrição", "Forma de pagamento", "Valor", "Parte do parceiro"];
  const lines: string[][] = [header];
  const row = (cols: { tipo: string; data: string; nome: string; desc: string; sit: string; forma: string; valor: string; parceiro?: string }) =>
    lancado
      ? [cols.tipo, cols.data, cols.nome, cols.desc, cols.sit, cols.forma, cols.valor, cols.parceiro ?? ""]
      : [cols.tipo, cols.data, cols.nome, cols.desc, cols.forma, cols.valor, cols.parceiro ?? ""];

  const revenueLabel = lancado ? "Tratamento" : "Recebimento";
  for (const g of report.groups) {
    for (const it of g.items) {
      lines.push(
        row({
          tipo: g.rental ? "Locação" : revenueLabel,
          data: formatDay(g.day),
          nome: g.name,
          desc: it.description,
          sit: it.paid ? "Pago" : "Em aberto",
          forma: it.paymentMethod ?? "",
          valor: money(it.amount),
          parceiro: it.partnerAmount > 0 ? money(it.partnerAmount) : "",
        })
      );
    }
    if (g.items.length > 1) {
      lines.push(row({ tipo: "", data: "", nome: "", desc: `Total ${g.name}`, sit: "", forma: "", valor: money(g.total) }));
    }
  }
  for (const e of report.expenses) {
    lines.push(
      row({
        tipo: "Despesa",
        data: formatDay(e.day),
        nome: e.category ?? "",
        desc: e.description,
        sit: "Pago",
        forma: e.paymentMethod ?? "",
        valor: `-${money(e.amount)}`,
      })
    );
  }
  lines.push([]);
  const total = (label: string, v: number) => row({ tipo: "", data: "", nome: "", desc: label, sit: "", forma: "", valor: money(v) });
  if (report.totalPartner > 0) {
    lines.push(total(lancado ? "Total lançado (bruto)" : "Total recebido (bruto)", report.totalGross));
    lines.push(total("Parte de parceiros", report.totalPartner));
  }
  lines.push(total(lancado ? "Receita da clínica (lançada)" : "Receita da clínica (recebida)", report.totalRevenue));
  if (lancado) lines.push(total("Lançado e ainda em aberto", report.totalOpen));
  lines.push(total("Total de despesas pagas", report.totalExpenses));
  lines.push(total("Saldo do mês", report.balance));

  return "﻿" + lines.map((l) => l.map(csvField).join(";")).join("\r\n");
}
