import type { SupabaseClient } from "@supabase/supabase-js";
import { brDayRangeUtc } from "@/lib/date";
import type { Appointment } from "@/lib/database.types";
import type { BusyRange } from "@/lib/mobileAgenda";

/** Consultas e salas alugadas de um dia (calendário do Brasil). */
export async function loadDayAgenda(
  supabase: SupabaseClient,
  clinic: { id: string; room_rental_enabled?: boolean | null },
  dateStr: string
): Promise<{ appointments: Appointment[]; rentals: BusyRange[] }> {
  const { fromIso, toIso } = brDayRangeUtc(dateStr);
  const [appts, rentals] = await Promise.all([
    supabase
      .from("appointments")
      .select("*")
      .eq("clinic_id", clinic.id)
      .gte("scheduled_at", fromIso)
      .lt("scheduled_at", toIso)
      .order("scheduled_at", { ascending: true }),
    clinic.room_rental_enabled
      ? supabase
          .from("room_rentals")
          .select("starts_at, ends_at")
          .eq("clinic_id", clinic.id)
          .eq("status", "agendada")
          .lt("starts_at", toIso)
          .gt("ends_at", fromIso)
      : Promise.resolve({ data: [] as { starts_at: string; ends_at: string }[] }),
  ]);
  return {
    appointments: (appts.data as Appointment[]) ?? [],
    rentals: ((rentals.data ?? []) as { starts_at: string; ends_at: string }[]).map((r) => ({ start: r.starts_at, end: r.ends_at })),
  };
}
