import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadDayAgenda } from "@/lib/mobileAgendaServer";
import { busyRanges, freeStartTimes } from "@/lib/mobileAgenda";

export const dynamic = "force-dynamic";

/**
 * Horários livres de um dia pra agendar/remarcar no celular.
 * ?date=YYYY-MM-DD&duration=30|60&exclude=<id da consulta sendo remarcada>
 * A checagem definitiva de conflito continua sendo a da API de agendamentos.
 */
export async function GET(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const date = req.nextUrl.searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "invalid_date" }, { status: 400 });
  const duration = Number(req.nextUrl.searchParams.get("duration") ?? "30");
  if (!Number.isInteger(duration) || duration < 15 || duration > 240) {
    return NextResponse.json({ error: "invalid_duration" }, { status: 400 });
  }
  const exclude = req.nextUrl.searchParams.get("exclude") ?? undefined;

  const supabase = await createSupabaseServerClient();
  const { appointments, rentals } = await loadDayAgenda(supabase, auth.clinic, date);
  return NextResponse.json({ slots: freeStartTimes(date, busyRanges(appointments, rentals, exclude), duration) });
}
