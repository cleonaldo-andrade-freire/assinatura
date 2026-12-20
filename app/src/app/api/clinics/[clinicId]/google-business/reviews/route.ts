import { NextRequest, NextResponse } from "next/server";
import { listReviews, GoogleBusinessError } from "@/lib/googleBusiness";
import { getConnectedAccess, requireOwner } from "@/lib/googleBusinessServer";

/** Avaliações do perfil conectado, mais recentes primeiro (paginado pelo Google). */
export async function GET(req: NextRequest, { params }: { params: { clinicId: string } }) {
  if (!(await requireOwner(params.clinicId))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const access = await getConnectedAccess(params.clinicId);
    if (!access) return NextResponse.json({ error: "not_connected" }, { status: 400 });
    const page = await listReviews(
      access.accessToken,
      access.connection.account_name,
      access.connection.location_name,
      req.nextUrl.searchParams.get("pageToken")
    );
    return NextResponse.json(page);
  } catch (err) {
    console.error("Google Business (avaliações):", err);
    if (err instanceof GoogleBusinessError && err.accessNotGranted) {
      return NextResponse.json({ error: "access_not_granted" }, { status: 503 });
    }
    return NextResponse.json({ error: "google_error" }, { status: 502 });
  }
}
