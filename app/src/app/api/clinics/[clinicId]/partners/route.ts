import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { partnerSchema } from "@/lib/partners";


/** Parceiros da clínica (dentistas de outras especialidades). */
export async function GET(_req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("partners")
    .select("*")
    .eq("clinic_id", params.clinicId)
    .order("active", { ascending: false })
    .order("name", { ascending: true });
  return NextResponse.json({ partners: data ?? [] });
}

export async function POST(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = partnerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body", message: parsed.error.issues[0]?.message }, { status: 400 });
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("partners")
    .insert({
      clinic_id: params.clinicId,
      name: parsed.data.name,
      specialty: parsed.data.specialty || null,
      cro: parsed.data.cro || null,
      default_clinic_pct: parsed.data.default_clinic_pct,
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: "insert_failed", message: error.message }, { status: 500 });
  return NextResponse.json({ partner: data }, { status: 201 });
}
