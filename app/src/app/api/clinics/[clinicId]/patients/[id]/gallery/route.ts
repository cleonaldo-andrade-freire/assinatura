import { NextRequest, NextResponse } from "next/server";
import { getCurrentClinic } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadPatientGallery } from "@/lib/patientGallery";

/** Imagens enviadas + fotos dos atendimentos do paciente (aba Imagens). */
export async function GET(_req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const clinic = await getCurrentClinic();
  if (!clinic || clinic.id !== params.clinicId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const supabase = await createSupabaseServerClient();
  const items = await loadPatientGallery(supabase, clinic.id, params.id);
  return NextResponse.json({ items });
}
