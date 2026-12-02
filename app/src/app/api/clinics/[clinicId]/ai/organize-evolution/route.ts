import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getClinicAndRole } from "@/lib/auth";
import { EvolutionAiError, organizeEvolutionText } from "@/lib/evolutionAi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  text: z.string().trim().min(3).max(4000),
  procedures: z.array(z.string().max(200)).max(20).default([]),
});

/** "✨ Organizar texto" da evolução (app do celular). Só a dona da clínica. */
export async function POST(req: NextRequest, { params }: { params: { clinicId: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  try {
    const text = await organizeEvolutionText(parsed.data.text, parsed.data.procedures);
    return NextResponse.json({ text });
  } catch (err) {
    if (err instanceof EvolutionAiError) {
      return NextResponse.json({ error: "ai_failed", message: err.message }, { status: 422 });
    }
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "busy", message: "A IA está ocupada agora. Tente em alguns segundos." }, { status: 503 });
    }
    if (err instanceof Anthropic.APIError) {
      console.error(`[organize-evolution] erro da API ${err.status}`);
      return NextResponse.json({ error: "ai_failed", message: "Não deu pra organizar agora. O texto ditado continua salvo." }, { status: 502 });
    }
    console.error("[organize-evolution] falha:", (err as Error).message);
    return NextResponse.json({ error: "ai_failed", message: "Não deu pra organizar agora. O texto ditado continua salvo." }, { status: 502 });
  }
}
