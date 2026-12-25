import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnamnesisAiAnalysis, AnamnesisAnswer } from "@/lib/database.types";

/**
 * Análise da anamnese por IA, gerada logo depois que o paciente assina:
 * resumo do perfil (sexo, idade, queixa e respostas) e observações sobre os
 * três medicamentos mais usados na clínica — amoxicilina, dexametasona e
 * Tylex (paracetamol + codeína). É apoio à decisão da dentista, não conduta.
 *
 * Só vão pra IA sexo, idade, queixa e as perguntas/respostas — nunca nome,
 * CPF, telefone ou endereço do paciente.
 */
const SYSTEM = `Você é um assistente de apoio clínico para uma dentista no Brasil. Recebe a anamnese odontológica de um paciente (sexo, idade, queixa principal e as perguntas de saúde com as respostas) e prepara um resumo curto para ela consultar antes de atender e antes de prescrever.

O foco principal é a segurança dos três medicamentos que a clínica mais prescreve:
- Amoxicilina (antibiótico, penicilina).
- Dexametasona (corticoide, geralmente dose única ou curta, pré/pós-operatória).
- Tylex (paracetamol + codeína, analgésico com opioide).

Para cada um, classifique a situação deste paciente:
- "liberado": nada nas respostas contraindica ou pede cuidado especial.
- "cautela": pode usar, mas com ajuste, monitoramento ou orientação específica (diga qual).
- "evitar": há contraindicação ou risco relevante nas respostas; sugira alternativa usual em odontologia quando houver.

Pontos que costumam mudar a conduta (use como lembrete, não como lista a repetir):
- Amoxicilina: alergia a penicilina ou outros betalactâmicos (alternativas usuais: clindamicina ou azitromicina); doença renal (ajuste de dose); uso de varfarina/anticoagulante (pode aumentar o efeito); metotrexato; mononucleose.
- Dexametasona: diabetes (eleva a glicemia), hipertensão não controlada, gastrite/úlcera, infecção ativa não tratada ou fúngica sistêmica, glaucoma, osteoporose, imunossupressão, tuberculose; associação com anti-inflamatório aumenta risco gástrico; gestação pede avaliação.
- Tylex: doença do fígado ou consumo frequente de álcool (paracetamol); asma, DPOC ou apneia do sono (codeína deprime a respiração); gestação e amamentação (codeína: evitar); menores de 12 anos (contraindicado); uso de calmantes, benzodiazepínicos, antidepressivos sedativos ou outros opioides; histórico de dependência; idosos (mais sonolência e risco de queda); prisão de ventre.
- Paciente do sexo feminino em idade fértil: se a anamnese não responde sobre gestação ou amamentação, peça para confirmar antes de prescrever.
- Profilaxia antibiótica: cardiopatias de risco para endocardite (prótese valvar, endocardite prévia, algumas cardiopatias congênitas) podem pedir antibiótico profilático antes de procedimentos com sangramento.
- Outros achados relevantes para o atendimento: anticoagulantes ou antiagregantes (sangramento), bifosfonatos (osteonecrose), pressão alta (anestésico com vasoconstritor), diabetes descompensado (cicatrização), alergia a anestésico, látex ou outros medicamentos.

Regras:
- Baseie-se somente no que foi respondido. Não invente doença, medicação ou alergia. Se uma informação importante não foi perguntada ou ficou ambígua, coloque em "confirmar".
- Respostas "Sim" com observação: leia a observação, ela costuma dizer qual doença ou remédio.
- "perfil": 1 a 3 frases com sexo, idade, queixa principal e os achados de saúde mais relevantes. Se não houver queixa descrita, diga isso.
- "alertas": só o que realmente importa para a segurança do atendimento, do mais grave para o menos grave. Nível "alto" para risco sério (alergia confirmada, anticoagulante, cardiopatia de risco, gestação); "atencao" para o resto. Lista vazia se nada se destaca.
- "medicamentos": exatamente um item para cada um dos três medicamentos, nesta ordem: amoxicilina, dexametasona, tylex. "observacao" em uma ou duas frases objetivas.
- "sugestoes": condutas práticas para a dentista (ex.: alternativa ao medicamento, medir pressão antes, pedir glicemia, falar com o médico do paciente). No máximo 5. Lista vazia se não houver.
- "confirmar": perguntas que a dentista deve fazer ao paciente antes de prescrever. No máximo 5.
- Português do Brasil, frases curtas, tom de prontuário, sem markdown.`;

const analysisSchema = z.object({
  perfil: z.string(),
  alertas: z.array(z.object({ nivel: z.enum(["alto", "atencao"]), texto: z.string() })),
  medicamentos: z.array(
    z.object({
      medicamento: z.enum(["amoxicilina", "dexametasona", "tylex"]),
      situacao: z.enum(["liberado", "cautela", "evitar"]),
      observacao: z.string(),
    })
  ),
  sugestoes: z.array(z.string()),
  confirmar: z.array(z.string()),
});

const MED_ORDER = ["amoxicilina", "dexametasona", "tylex"] as const;

let client: Anthropic | null = null;

export class AnamnesisAiError extends Error {}

export interface AnamnesisAiInput {
  sex: "F" | "M" | null;
  age: number | null;
  answers: AnamnesisAnswer[];
}

export async function analyzeAnamnesis(input: AnamnesisAiInput): Promise<AnamnesisAiAnalysis> {
  client ??= new Anthropic();

  const sexLabel = input.sex === "F" ? "feminino" : input.sex === "M" ? "masculino" : "não informado";
  const ageLabel = input.age !== null ? `${input.age} anos` : "não informada";
  const qa = input.answers.map((a, i) => `${i + 1}. ${a.question}\nResposta: ${a.answer}`).join("\n\n");
  const content = `Sexo: ${sexLabel}\nIdade: ${ageLabel}\n\nAnamnese:\n${qa}`;

  let response;
  try {
    response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // Raciocínio clínico com consequência: esforço médio (o padrão do modelo).
      output_config: { effort: "medium", format: betaZodOutputFormat(analysisSchema) },
      // Se o classificador de segurança recusar, o próprio servidor tenta de
      // novo em outro modelo, na mesma chamada.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content }],
    });
  } catch (err) {
    // parse() lança erro de JSON quando a resposta não fecha com o esquema.
    if (err instanceof Anthropic.APIError) throw err;
    throw new AnamnesisAiError("A IA devolveu uma resposta incompleta. Tente gerar de novo.");
  }

  if (response.stop_reason === "refusal") {
    throw new AnamnesisAiError("A IA não conseguiu analisar esta anamnese.");
  }
  if (response.stop_reason !== "end_turn" || !response.parsed_output) {
    throw new AnamnesisAiError("A IA devolveu uma resposta incompleta. Tente gerar de novo.");
  }

  const out = response.parsed_output;
  // Um item por medicamento, sempre na mesma ordem — a tela conta com isso.
  const medicamentos = MED_ORDER.map(
    (m) =>
      out.medicamentos.find((x) => x.medicamento === m) ?? {
        medicamento: m,
        situacao: "cautela" as const,
        observacao: "A IA não avaliou este medicamento. Confira a anamnese antes de prescrever.",
      }
  );
  return {
    perfil: out.perfil.trim(),
    alertas: out.alertas.filter((a) => a.texto.trim()),
    medicamentos,
    sugestoes: out.sugestoes.filter((s) => s.trim()).slice(0, 5),
    confirmar: out.confirmar.filter((s) => s.trim()).slice(0, 5),
  };
}

/** Idade em anos completos a partir de "AAAA-MM-DD" ou "DD/MM/AAAA". */
export function ageFromBirthDate(birthDate: string | null | undefined, now = new Date()): number | null {
  if (!birthDate) return null;
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(birthDate.trim());
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (br) [y, m, d] = [Number(br[3]), Number(br[2]), Number(br[1])];
  else return null;
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age >= 0 && age < 130 ? age : null;
}

/**
 * Sexo e nascimento do cadastro do paciente de uma anamnese: acha pelo
 * telefone, depois pelo CPF. O que vier em `known` tem prioridade.
 */
export async function loadSexAndBirthDate(
  supabase: SupabaseClient,
  anamnesis: { clinic_id: string; patient_phone: string | null; patient_cpf: string | null },
  known?: { sex?: "F" | "M" | null; birthDate?: string | null }
): Promise<{ sex: "F" | "M" | null; birthDate: string | null }> {
  let sex = known?.sex ?? null;
  let birthDate = known?.birthDate ?? null;
  if (sex && birthDate) return { sex, birthDate };

  let patient: { sex: string | null; birth_date: string | null } | null = null;
  for (const [column, value] of [
    ["phone", anamnesis.patient_phone],
    ["cpf", anamnesis.patient_cpf],
  ] as const) {
    if (patient || !value) continue;
    const { data } = await supabase
      .from("patients")
      .select("sex, birth_date")
      .eq("clinic_id", anamnesis.clinic_id)
      .eq(column, value)
      .limit(1)
      .maybeSingle();
    patient = data;
  }
  sex ??= patient?.sex === "F" || patient?.sex === "M" ? patient.sex : null;
  birthDate ??= patient?.birth_date ?? null;
  return { sex, birthDate };
}

/**
 * Gera a análise de uma anamnese e grava em `anamneses.ai_analysis`. Nunca
 * lança: falha vira `ai_analysis_error`, que a tela mostra com "tentar de novo".
 * Sexo e nascimento vêm do cadastro do paciente (achado pelo telefone, depois
 * pelo CPF — mesma régua de saveAnamnesisForm), a menos que quem chama passe.
 */
export async function runAnamnesisAnalysis(
  supabase: SupabaseClient,
  anamnesisId: string,
  known?: { sex?: "F" | "M" | null; birthDate?: string | null }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data: anamnesis } = await supabase
      .from("anamneses")
      .select("id, clinic_id, patient_phone, patient_cpf, answers")
      .eq("id", anamnesisId)
      .maybeSingle();
    if (!anamnesis) return { ok: false, error: "Anamnese não encontrada." };
    const answers = (anamnesis.answers as AnamnesisAnswer[]) ?? [];
    if (answers.length === 0) return { ok: false, error: "A anamnese não tem respostas." };

    const { sex, birthDate } = await loadSexAndBirthDate(supabase, anamnesis, known);

    const analysis = await analyzeAnamnesis({ sex, age: ageFromBirthDate(birthDate), answers });
    await supabase
      .from("anamneses")
      .update({ ai_analysis: analysis, ai_analysis_at: new Date().toISOString(), ai_analysis_error: null })
      .eq("id", anamnesisId);
    return { ok: true };
  } catch (err) {
    let message = "Não deu pra gerar a análise agora.";
    if (err instanceof AnamnesisAiError) message = err.message;
    else if (err instanceof Anthropic.RateLimitError) message = "A IA está ocupada agora. Tente em alguns minutos.";
    else if (err instanceof Anthropic.APIError) console.error(`[anamnesis-ai] erro da API ${err.status}`);
    else console.error("[anamnesis-ai] falha:", (err as Error).message);
    await supabase.from("anamneses").update({ ai_analysis_error: message }).eq("id", anamnesisId);
    return { ok: false, error: message };
  }
}
