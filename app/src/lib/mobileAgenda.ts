import { APPOINTMENT_SLOT_MINUTES, appointmentEndsAt, buildDaySlotTimes, isCancelled, rangesOverlap } from "@/lib/appointments";
import type { Appointment } from "@/lib/database.types";

/** Faixa ocupada da agenda (consulta ou sala alugada). */
export interface BusyRange {
  start: string;
  end: string;
}

export type TimelineItem =
  | { type: "appointment"; at: string; appointment: Appointment }
  | { type: "free"; at: string; from: string; to: string }
  | { type: "rental"; at: string; from: string; to: string };

/** Consultas não canceladas (exceto `excludeId`) + salas alugadas = o que ocupa a agenda. */
export function busyRanges(appointments: Appointment[], rentals: BusyRange[], excludeId?: string): BusyRange[] {
  return [
    ...appointments
      .filter((a) => !isCancelled(a.status) && a.id !== excludeId)
      .map((a) => ({ start: a.scheduled_at, end: appointmentEndsAt(a.scheduled_at, a.duration_minutes).toISOString() })),
    ...rentals,
  ];
}

function overlapsAny(start: Date, end: Date, busy: BusyRange[]): boolean {
  return busy.some((b) => rangesOverlap(start, end, new Date(b.start), new Date(b.end)));
}

/**
 * Horários de início livres num dia (grade de 30 min, expediente 08h–21h),
 * pra uma consulta de `durationMinutes`: não sobrepõe nada, termina até o fim
 * do expediente e ainda não passou.
 */
export function freeStartTimes(dateStr: string, busy: BusyRange[], durationMinutes: number, nowMs = Date.now()): string[] {
  const slots = buildDaySlotTimes(dateStr);
  if (slots.length === 0) return [];
  const dayEnd = appointmentEndsAt(slots[slots.length - 1], APPOINTMENT_SLOT_MINUTES).getTime();
  return slots.filter((s) => {
    const start = new Date(s);
    const end = appointmentEndsAt(s, durationMinutes);
    return start.getTime() > nowMs && end.getTime() <= dayEnd && !overlapsAny(start, end, busy);
  });
}

/**
 * Linha do tempo do dia pro celular: consultas (inclusive canceladas, que não
 * ocupam horário), salas alugadas e as faixas LIVRES ainda por vir, juntando
 * os slots de 30 min seguidos ("Livre 09:00–11:00").
 */
export function buildTimeline(
  dateStr: string,
  appointments: Appointment[],
  rentals: BusyRange[],
  nowMs = Date.now()
): TimelineItem[] {
  const items: TimelineItem[] = appointments.map((a) => ({ type: "appointment", at: a.scheduled_at, appointment: a }));
  for (const r of rentals) items.push({ type: "rental", at: r.start, from: r.start, to: r.end });

  const busy = busyRanges(appointments, rentals);
  let run: { from: string; to: string } | null = null;
  for (const s of buildDaySlotTimes(dateStr)) {
    const start = new Date(s);
    const end = appointmentEndsAt(s, APPOINTMENT_SLOT_MINUTES);
    const free = end.getTime() > nowMs && !overlapsAny(start, end, busy);
    if (free) {
      const from = start.getTime() < nowMs ? new Date(nowMs).toISOString() : s;
      if (run && run.to === s) run.to = end.toISOString();
      else {
        if (run) items.push({ type: "free", at: run.from, ...run });
        run = { from, to: end.toISOString() };
      }
    } else if (run) {
      items.push({ type: "free", at: run.from, ...run });
      run = null;
    }
  }
  if (run) items.push({ type: "free", at: run.from, ...run });

  return items.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

/** "HH:mm" no horário de Brasília. */
export function brTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
}

/** Próximos `count` dias a partir de `fromDate` ("YYYY-MM-DD"), pra os botões de dia. */
export function nextDays(fromDate: string, count: number): string[] {
  const [y, m, d] = fromDate.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const dt = new Date(Date.UTC(y, m - 1, d + i, 12));
    return dt.toISOString().slice(0, 10);
  });
}

/** "Hoje", "Amanhã" ou "qua 10/12". */
export function dayChipLabel(dateStr: string, today: string): string {
  const [tomorrow] = nextDays(today, 2).slice(1);
  if (dateStr === today) return "Hoje";
  if (dateStr === tomorrow) return "Amanhã";
  const dt = new Date(`${dateStr}T12:00:00-03:00`);
  const wd = dt.toLocaleDateString("pt-BR", { weekday: "short", timeZone: "America/Sao_Paulo" }).replace(".", "");
  return `${wd} ${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}`;
}
