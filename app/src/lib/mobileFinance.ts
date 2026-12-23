import type { SupabaseClient } from "@supabase/supabase-js";
import { clinicShare } from "@/lib/partnerShare";
import { brDateOnly, firstOfNextMonth } from "@/lib/date";

/**
 * Resumo financeiro de um mês pro app do celular (/m). Mesma régua do
 * dashboard do computador (dashboard/page.tsx): receita = débitos de paciente
 * pagos no mês + locação da sala paga no mês; despesa = despesas pagas no mês.
 */
export interface MonthFinance {
  month: string; // "2026-12"
  received: number;
  expensesPaid: number;
  balance: number;
  /** Débitos de pacientes em aberto (todos, não só do mês). */
  receivable: number;
  receivableCount: number;
  /** Despesas pendentes que vencem até o fim do mês (inclui atrasadas). */
  payable: number;
  payableCount: number;
  overdueCount: number;
  /** O que entrou no mês, uma linha por pagador e dia (mais recente primeiro). */
  receivedEntries: ReceivedEntry[];
  /** Contas do quadro "A pagar", por vencimento (atrasadas primeiro). */
  payableEntries: PayableEntry[];
  /** Despesas pagas no mês (mais recente primeiro). */
  paidExpenseEntries: PaidExpenseEntry[];
}

export interface PaidExpenseEntry {
  /** paid_at do pagamento. */
  date: string;
  description: string;
  category: string | null;
  amount: number;
}

export interface PayableEntry {
  /** due_date "AAAA-MM-DD". */
  dueDate: string;
  description: string;
  amount: number;
  overdue: boolean;
}

export interface ReceivedEntry {
  name: string;
  /** paid_at do recebimento. */
  date: string;
  /** Total do pagador naquele dia. */
  amount: number;
  /** Aluguel da sala (o "paciente" é o locatário). */
  rental: boolean;
  /** Tratamentos (ou o aluguel) pagos, com o valor de cada um. */
  items: { description: string; amount: number }[];
}

/** Nome de uma relação embutida do Supabase — pode vir objeto ou array. */
function embeddedName(rel: unknown): string | null {
  const row = Array.isArray(rel) ? rel[0] : rel;
  return (row as { name?: string } | null)?.name ?? null;
}

const DAY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/** Junta débitos do mesmo pagador no mesmo dia (vários procedimentos pagos de uma vez) numa linha só. */
export function groupReceivedEntries(entries: ReceivedEntry[]): ReceivedEntry[] {
  const map = new Map<string, ReceivedEntry>();
  for (const e of entries) {
    const key = `${e.rental ? "r" : "p"}|${e.name}|${DAY_FMT.format(new Date(e.date))}`;
    const cur = map.get(key);
    if (cur) {
      cur.amount += e.amount;
      cur.items.push(...e.items);
    } else map.set(key, { ...e, items: [...e.items] });
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** "2026-12" válido e não-futuro; senão o mês atual (horário de Brasília). */
export function resolveMonth(param: string | undefined, today = brDateOnly()): string {
  const current = today.slice(0, 7);
  if (!param || !/^\d{4}-(0[1-9]|1[0-2])$/.test(param)) return current;
  return param > current ? current : param;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const name = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${y}`;
}

/** Variação percentual; null quando não há base de comparação. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

const sum = (rows: { amount: unknown }[] | null) => (rows ?? []).reduce((s, r) => s + Number(r.amount), 0);

/** Recebido, despesas pagas e saldo de um mês. */
async function monthTotals(supabase: SupabaseClient, clinicId: string, month: string, roomRental: boolean) {
  const start = `${month}-01`;
  const end = firstOfNextMonth(start);
  const [debits, rentals, expenses] = await Promise.all([
    supabase
      .from("treatment_debits")
      .select("amount, clinic_amount, paid_at, description, patients(name)")
      .eq("clinic_id", clinicId)
      .eq("status", "pago")
      .gte("paid_at", start)
      .lt("paid_at", end),
    roomRental
      ? supabase
          .from("room_rentals")
          .select("amount, paid_at, room_tenants(name)")
          .eq("clinic_id", clinicId)
          .eq("status", "agendada")
          .gte("paid_at", start)
          .lt("paid_at", end)
      : Promise.resolve({ data: [] as { amount: unknown; paid_at: unknown; room_tenants: unknown }[] }),
    supabase
      .from("expenses")
      .select("amount, paid_at, description, category")
      .eq("clinic_id", clinicId)
      .eq("status", "pago")
      .gte("paid_at", start)
      .lt("paid_at", end)
      .order("paid_at", { ascending: false }),
  ]);
  // Parceria: entra só a parte da clínica (o paciente pagou o integral).
  const received = (debits.data ?? []).reduce((s, d) => s + clinicShare(d as { amount: number; clinic_amount: number | null }), 0) + sum(rentals.data);
  const expensesPaid = sum(expenses.data);
  const receivedEntries = groupReceivedEntries([
    ...(debits.data ?? []).map((d) => ({
      name: embeddedName(d.patients) ?? "Paciente",
      date: d.paid_at as string,
      amount: clinicShare(d as { amount: number; clinic_amount: number | null }),
      rental: false,
      items: [
        {
          description: ((d.description as string) || "Tratamento") + (d.clinic_amount == null ? "" : " (parte da clínica)"),
          amount: clinicShare(d as { amount: number; clinic_amount: number | null }),
        },
      ],
    })),
    ...(rentals.data ?? []).map((r) => ({
      name: embeddedName(r.room_tenants) ?? "Locatário",
      date: r.paid_at as string,
      amount: Number(r.amount),
      rental: true,
      items: [{ description: "Aluguel da sala", amount: Number(r.amount) }],
    })),
  ]);
  const paidExpenseEntries: PaidExpenseEntry[] = (expenses.data ?? []).map((e) => ({
    date: e.paid_at as string,
    description: (e.description as string) || "Despesa",
    category: (e.category as string | null) ?? null,
    amount: Number(e.amount),
  }));
  return { received, expensesPaid, balance: received - expensesPaid, receivedEntries, paidExpenseEntries };
}

export async function getMonthFinance(
  supabase: SupabaseClient,
  clinicId: string,
  month: string,
  roomRental: boolean
): Promise<{ current: MonthFinance; previous: { received: number; balance: number } }> {
  const monthEnd = firstOfNextMonth(`${month}-01`);
  const today = brDateOnly();
  const [current, previous, openDebits, pendingExpenses] = await Promise.all([
    monthTotals(supabase, clinicId, month, roomRental),
    monthTotals(supabase, clinicId, shiftMonth(month, -1), roomRental),
    supabase.from("treatment_debits").select("amount").eq("clinic_id", clinicId).eq("status", "aberto"),
    supabase
      .from("expenses")
      .select("amount, due_date, description")
      .eq("clinic_id", clinicId)
      .eq("status", "pendente")
      .lt("due_date", monthEnd)
      .order("due_date", { ascending: true }),
  ]);
  const payableEntries: PayableEntry[] = (pendingExpenses.data ?? []).map((e) => ({
    dueDate: e.due_date as string,
    description: (e.description as string) || "Despesa",
    amount: Number(e.amount),
    overdue: (e.due_date as string) < today,
  }));
  return {
    current: {
      month,
      ...current,
      receivable: sum(openDebits.data),
      receivableCount: openDebits.data?.length ?? 0,
      payable: sum(pendingExpenses.data),
      payableCount: pendingExpenses.data?.length ?? 0,
      overdueCount: payableEntries.filter((e) => e.overdue).length,
      payableEntries,
    },
    previous: { received: previous.received, balance: previous.balance },
  };
}
