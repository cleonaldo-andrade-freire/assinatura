import Anthropic from "@anthropic-ai/sdk";

/**
 * "✨ Organizar texto" da evolução no app do celular: transforma o que a
 * dentista ditou (fala solta, números por extenso, erros do reconhecimento
 * de voz) em texto clínico limpo. Só o texto ditado e os nomes dos
 * procedimentos marcados vão pra IA — nunca nome, CPF ou telefone do paciente.
 */
const SYSTEM = `Você reescreve anotações de evolução clínica odontológica ditadas por voz, em português do Brasil.

Regras:
- Mantenha exatamente os fatos ditados. Não invente procedimento, material, dente, medicação, queixa ou conduta que não foi dito.
- Corrija erros típicos de reconhecimento de voz e escreva números e dentes em algarismos (ex.: "trinta e seis" → "36", "elemento quarenta e seis" → "elemento 46").
- Use terminologia odontológica usual e frases curtas, em tom de prontuário (terceira pessoa ou impessoal: "Realizada restauração em resina composta no elemento 36.").
- Se o texto mencionar o nome de alguém, não repita o nome: use "paciente".
- Responda somente com o texto final da evolução, em texto simples (sem markdown, sem títulos, sem comentários sobre o que você fez).`;

let client: Anthropic | null = null;

export class EvolutionAiError extends Error {}

export async function organizeEvolutionText(dictated: string, procedures: string[]): Promise<string> {
  client ??= new Anthropic();
  const context = procedures.length > 0 ? `Procedimentos marcados no atendimento: ${procedures.join("; ")}.\n\n` : "";

  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 8000,
    // Tarefa curta e simples: esforço baixo deixa a resposta rápida e barata.
    output_config: { effort: "low" },
    // Se o classificador de segurança recusar, o próprio servidor tenta de novo
    // em outro modelo, na mesma chamada.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    messages: [{ role: "user", content: `${context}Texto ditado:\n"""\n${dictated}\n"""` }],
  });

  if (response.stop_reason === "refusal") {
    throw new EvolutionAiError("A IA não conseguiu organizar este texto. Revise manualmente.");
  }
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
  if (!text) throw new EvolutionAiError("A IA não devolveu texto. Tente de novo.");
  return text;
}
