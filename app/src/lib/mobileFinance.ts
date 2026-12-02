import type { SupabaseClient } from "@supabase/supabase-js";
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
    supabase.from("treatment_debits").select("amount").eq("clinic_id", clinicId).eq("status", "pago").gte("paid_at", start).lt("paid_at", end),
    roomRental
      ? supabase.from("room_rentals").select("amount").eq("clinic_id", clinicId).eq("status", "agendada").gte("paid_at", start).lt("paid_at", end)
      : Promise.resolve({ data: [] as { amount: unknown }[] }),
    supabase.from("expenses").select("amount").eq("clinic_id", clinicId).eq("status", "pago").gte("paid_at", start).lt("paid_at", end),
  ]);
  const received = sum(debits.data) + sum(rentals.data);
  const expensesPaid = sum(expenses.data);
  return { received, expensesPaid, balance: received - expensesPaid };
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
    supabase.from("expenses").select("amount, due_date").eq("clinic_id", clinicId).eq("status", "pendente").lt("due_date", monthEnd),
  ]);
  return {
    current: {
      month,
      ...current,
      receivable: sum(openDebits.data),
      receivableCount: openDebits.data?.length ?? 0,
      payable: sum(pendingExpenses.data),
      payableCount: pendingExpenses.data?.length ?? 0,
      overdueCount: (pendingExpenses.data ?? []).filter((e) => (e.due_date as string) < today).length,
    },
    previous: { received: previous.received, balance: previous.balance },
  };
}
