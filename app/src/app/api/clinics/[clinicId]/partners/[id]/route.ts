import { NextRequest, NextResponse } from "next/server";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { partnerSchema } from "@/lib/partners";

export async function PATCH(req: NextRequest, { params }: { params: { clinicId: string; id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = partnerSchema.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body", message: parsed.error.issues[0]?.message }, { status: 400 });
  const patch: Record<string, unknown> = { ...parsed.data, updated_at: new Date().toISOString() };
  if ("specialty" in parsed.data) patch.specialty = parsed.data.specialty || null;
  if ("cro" in parsed.data) patch.cro = parsed.data.cro || null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("partners")
    .update(patch)
    .eq("id", params.id)
    .eq("clinic_id", params.clinicId)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  return NextResponse.json({ partner: data });
}
