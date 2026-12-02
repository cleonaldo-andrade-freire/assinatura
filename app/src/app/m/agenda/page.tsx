import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { brDateOnly } from "@/lib/date";
import { isCancelled } from "@/lib/appointments";
import { buildTimeline, dayChipLabel, nextDays } from "@/lib/mobileAgenda";
import { loadDayAgenda } from "@/lib/mobileAgendaServer";
import { AgendaDay } from "@/components/m/AgendaDay";
import s from "@/components/m/mobileApp.module.css";

export const dynamic = "force-dynamic";

function shiftDay(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta, 12)).toISOString().slice(0, 10);
}

function longDate(date: string): string {
  return new Date(`${date}T12:00:00-03:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "America/Sao_Paulo",
  });
}

/** Agenda do dia — a tela de abertura do app do celular. */
export default async function MobileAgenda({ searchParams }: { searchParams: { dia?: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;

  const today = brDateOnly();
  const day = searchParams.dia && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.dia) ? searchParams.dia : today;

  const supabase = await createSupabaseServerClient();
  const { appointments, rentals } = await loadDayAgenda(supabase, clinic, day);
  const items = buildTimeline(day, appointments, rentals);

  const active = appointments.filter((a) => !isCancelled(a.status));
  const confirmed = active.filter((a) => a.status === "confirmado").length;
  const done = active.filter((a) => a.status === "atendido").length;
  const missed = active.filter((a) => a.status === "faltou").length;
  const tomorrow = nextDays(today, 2)[1];

  const label = day === today || day === tomorrow ? `${dayChipLabel(day, today)}, ${longDate(day)}` : longDate(day);

  return (
    <main className={s.page}>
      <div className={s.monthNav}>
        <a href={`/m/agenda?dia=${shiftDay(day, -1)}`} aria-label="Dia anterior">
          ‹
        </a>
        <span className={s.monthTitle} style={{ textTransform: "capitalize", fontSize: 16 }}>
          {label}
        </span>
        <a href={`/m/agenda?dia=${shiftDay(day, 1)}`} aria-label="Próximo dia">
          ›
        </a>
      </div>

      <div className={s.chips} style={{ marginBottom: 12 }}>
        <a href="/m/agenda" className={s.chip} aria-pressed={day === today} style={{ textDecoration: "none" }}>
          Hoje
        </a>
        <a href={`/m/agenda?dia=${tomorrow}`} className={s.chip} aria-pressed={day === tomorrow} style={{ textDecoration: "none" }}>
          Amanhã
        </a>
        <a href="/m/emitir?tipo=agendamento" className={s.chip} style={{ textDecoration: "none", marginLeft: "auto" }}>
          + Agendar
        </a>
      </div>

      <p className={s.daySummary}>
        {active.length === 0
          ? "Nenhum paciente agendado"
          : `${active.length} paciente${active.length === 1 ? "" : "s"} · ${confirmed} confirmado${confirmed === 1 ? "" : "s"}` +
            (done ? ` · ${done} atendido${done === 1 ? "" : "s"}` : "") +
            (missed ? ` · ${missed} falta${missed === 1 ? "" : "s"}` : "")}
      </p>

      <AgendaDay clinicId={clinic.id} today={today} items={items} />
    </main>
  );
}
