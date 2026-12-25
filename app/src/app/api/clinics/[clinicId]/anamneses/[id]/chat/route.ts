import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ageFromBirthDate, loadSexAndBirthDate } from "@/lib/anamnesisAi";
import { answerClinicalQuestion, clinicalChatMonthlyLimit, ClinicalChatError } from "@/lib/clinicalChat";
import { redactIdentifiers } from "@/lib/clinicalChatText";
import { brDateOnly, brDayRangeUtc, firstOfMonth } from "@/lib/date";
import type { AnamnesisAnswer, ClinicalChatMessage } from "@/lib/database.types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const COLUMNS = "id, role, content, sources, created_at";
const bodySchema = z.object({ text: z.string().trim().min(2).max(2000) });

type Params = { params: { clinicId: string; id: string } };

/** Só a dona da clínica, como o resto da anamnese no painel. */
async function load({ params }: Params) {
  const auth = await getClinicAndRole();
  if (!auth || auth.clinic.id !== params.clinicId || auth.role !== "owner") {
    return { error: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  const supabase = createSupabaseAdminClient();
  const { data: anamnesis } = await supabase
    .from("anamneses")
    .select("id, clinic_id, patient_name, patient_phone, patient_cpf, answers, ai_analysis")
    .eq("id", params.id)
    .eq("clinic_id", params.clinicId)
    .maybeSingle();
  if (!anamnesis) return { error: NextResponse.json({ error: "not_found" }, { status: 404 }) };
  return { supabase, anamnesis };
}

type Loaded = Exclude<Awaited<ReturnType<typeof load>>, { error: NextResponse }>;

async function loadMessages({ supabase, anamnesis }: Loaded): Promise<ClinicalChatMessage[]> {
  const { data, error } = await supabase
    .from("clinical_chat_messages")
    .select(COLUMNS)
    .eq("anamnesis_id", anamnesis.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return ((data ?? []) as ClinicalChatMessage[]).reverse();
}

async function usedThisMonth({ supabase, anamnesis }: Loaded): Promise<number> {
  const { count, error } = await supabase
    .from("clinical_chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("clinic_id", anamnesis.clinic_id)
    .eq("role", "user")
    .gte("created_at", brDayRangeUtc(firstOfMonth(brDateOnly())).fromIso);
  // Sem conseguir contar não dá pra garantir o teto de gasto: melhor parar.
  if (error) throw new Error(error.message);
  return count ?? 0;
}

function unavailable(err: unknown) {
  console.error("[clinical-chat] banco:", (err as Error).message);
  return NextResponse.json({ error: "unavailable", message: "O chat não está disponível agora. Tente de novo em instantes." }, { status: 503 });
}

/** Conversa salva desta anamnese e quantas perguntas restam no mês. */
export async function GET(_req: NextRequest, ctx: Params) {
  const loaded = await load(ctx);
  if ("error" in loaded) return loaded.error;
  try {
    const [messages, used] = await Promise.all([loadMessages(loaded), usedThisMonth(loaded)]);
    return NextResponse.json({ messages, remaining: Math.max(0, clinicalChatMonthlyLimit() - used) });
  } catch (err) {
    return unavailable(err);
  }
}

/**
 * Envia uma pergunta. A resposta sai em NDJSON, uma linha por evento:
 * question (pergunta gravada), searching, delta, done ou error. Se o celular
 * bloquear no meio, a geração continua e a resposta fica salva na conversa.
 */
export async function POST(req: NextRequest, ctx: Params) {
  const loaded = await load(ctx);
  if ("error" in loaded) return loaded.error;
  const { supabase, anamnesis } = loaded;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body", message: "Escreva uma pergunta de até 2.000 caracteres." }, { status: 400 });
  }

  let history: ClinicalChatMessage[];
  let question: ClinicalChatMessage;
  let context: Parameters<typeof answerClinicalQuestion>[0];
  let remaining: number;
  try {
    const limit = clinicalChatMonthlyLimit();
    const used = await usedThisMonth(loaded);
    if (used >= limit) {
      return NextResponse.json(
        { error: "limit_reached", message: `A clínica já usou as ${limit} perguntas deste mês. O chat volta no dia 1º.` },
        { status: 429 }
      );
    }
    remaining = limit - used - 1;
    const [previous, { sex, birthDate }] = await Promise.all([loadMessages(loaded), loadSexAndBirthDate(supabase, anamnesis)]);
    history = previous;
    context = {
      sex,
      age: ageFromBirthDate(birthDate),
      answers: (anamnesis.answers as AnamnesisAnswer[]) ?? [],
      analysis: anamnesis.ai_analysis,
    };
    const { data, error } = await supabase
      .from("clinical_chat_messages")
      .insert({
        clinic_id: anamnesis.clinic_id,
        anamnesis_id: anamnesis.id,
        role: "user",
        content: redactIdentifiers(parsed.data.text, anamnesis.patient_name),
      })
      .select(COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    question = data as ClinicalChatMessage;
  } catch (err) {
    return unavailable(err);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // Celular saiu da tela: segue gerando pra resposta ficar salva.
        }
      };
      send({ type: "question", message: question, remaining });
      try {
        const answer = await answerClinicalQuestion(context, [...history, question], {
          text: (text) => send({ type: "delta", text }),
          searching: () => send({ type: "searching" }),
        });
        const { data, error } = await supabase
          .from("clinical_chat_messages")
          .insert({
            clinic_id: anamnesis.clinic_id,
            anamnesis_id: anamnesis.id,
            role: "assistant",
            content: answer.text,
            sources: answer.sources,
          })
          .select(COLUMNS)
          .single();
        if (error) throw new Error(error.message);
        send({ type: "done", message: data });
      } catch (err) {
        // Pergunta sem resposta não conta no limite nem fica na conversa.
        await supabase.from("clinical_chat_messages").delete().eq("id", question.id);
        let message = "Não deu pra responder agora. Tente de novo.";
        if (err instanceof ClinicalChatError) message = err.message;
        else if (err instanceof Anthropic.RateLimitError) message = "A IA está ocupada agora. Tente em alguns minutos.";
        else if (err instanceof Anthropic.APIError) console.error(`[clinical-chat] erro da API ${err.status}`);
        else console.error("[clinical-chat] falha:", (err as Error).message);
        send({ type: "error", message });
      }
      try {
        controller.close();
      } catch {
        // Já fechado pelo navegador.
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
