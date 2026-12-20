import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deleteReviewReply, replyToReview, reviewBelongsTo, GoogleBusinessError } from "@/lib/googleBusiness";
import { getConnectedAccess, requireOwner } from "@/lib/googleBusinessServer";

const putSchema = z.object({ reviewName: z.string().min(1).max(300), comment: z.string().trim().min(1).max(4000) });
const deleteSchema = z.object({ reviewName: z.string().min(1).max(300) });

async function handle(req: NextRequest, clinicId: string, mode: "put" | "delete") {
  if (!(await requireOwner(clinicId))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const parsed = mode === "put" ? putSchema.safeParse(body) : deleteSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  try {
    const access = await getConnectedAccess(clinicId);
    if (!access) return NextResponse.json({ error: "not_connected" }, { status: 400 });
    const { reviewName } = parsed.data;
    if (!reviewBelongsTo(reviewName, access.connection.account_name, access.connection.location_name)) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    if (mode === "put") await replyToReview(access.accessToken, reviewName, (parsed.data as z.infer<typeof putSchema>).comment);
    else await deleteReviewReply(access.accessToken, reviewName);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Google Business (resposta):", err);
    if (err instanceof GoogleBusinessError && err.accessNotGranted) {
      return NextResponse.json({ error: "access_not_granted" }, { status: 503 });
    }
    return NextResponse.json({ error: "google_error" }, { status: 502 });
  }
}

/** Responde (ou edita a resposta) publicamente a uma avaliação — aparece no Google em nome da clínica. */
export async function PUT(req: NextRequest, { params }: { params: { clinicId: string } }) {
  return handle(req, params.clinicId, "put");
}

/** Apaga a resposta da clínica. */
export async function DELETE(req: NextRequest, { params }: { params: { clinicId: string } }) {
  return handle(req, params.clinicId, "delete");
}
