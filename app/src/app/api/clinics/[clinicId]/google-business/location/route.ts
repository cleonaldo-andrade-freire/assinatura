import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAccessToken, listLocations, GoogleBusinessError } from "@/lib/googleBusiness";
import { getConnection, requireOwner } from "@/lib/googleBusinessServer";

function errorResponse(err: unknown) {
  console.error("Google Business (perfis):", err);
  if (err instanceof GoogleBusinessError && err.accessNotGranted) {
    return NextResponse.json({ error: "access_not_granted" }, { status: 503 });
  }
  return NextResponse.json({ error: "google_error" }, { status: 502 });
}

/** Perfis de empresa a que a conta conectada tem acesso. */
export async function GET(_req: NextRequest, { params }: { params: { clinicId: string } }) {
  if (!(await requireOwner(params.clinicId))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const connection = await getConnection(params.clinicId);
  if (!connection) return NextResponse.json({ error: "not_connected" }, { status: 400 });
  try {
    const locations = await listLocations(await getAccessToken(connection.refresh_token));
    return NextResponse.json({ locations });
  } catch (err) {
    return errorResponse(err);
  }
}

const bodySchema = z.object({ locationName: z.string().min(1).max(200) });

/** Escolhe qual perfil é o da clínica (confere que a conta tem acesso a ele). */
export async function POST(req: NextRequest, { params }: { params: { clinicId: string } }) {
  if (!(await requireOwner(params.clinicId))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  const connection = await getConnection(params.clinicId);
  if (!connection) return NextResponse.json({ error: "not_connected" }, { status: 400 });

  try {
    const locations = await listLocations(await getAccessToken(connection.refresh_token));
    const chosen = locations.find((l) => l.locationName === parsed.data.locationName);
    if (!chosen) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const supabase = createSupabaseAdminClient();
    await supabase
      .from("clinic_google_business")
      .update({ account_name: chosen.accountName, location_name: chosen.locationName, location_title: chosen.title })
      .eq("clinic_id", params.clinicId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
