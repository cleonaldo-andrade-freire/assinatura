/**
 * Situação de uma anamnese do ponto de vista da dentista:
 *  - "assinada": paciente respondeu e assinou;
 *  - "respondida": respondeu (rascunho ou envio) mas ainda não assinou — as
 *    respostas já servem pro atendimento;
 *  - "aguardando": link enviado, paciente ainda não respondeu.
 */
export type AnamnesisState = "assinada" | "respondida" | "aguardando";

export function anamnesisState(filledAt: string | null, signed: boolean): AnamnesisState {
  if (signed) return "assinada";
  return filledAt ? "respondida" : "aguardando";
}

export const ANAMNESIS_STATE_LABEL: Record<AnamnesisState, string> = {
  assinada: "Assinada",
  respondida: "Respondida · falta assinar",
  aguardando: "Aguardando paciente",
};

/** Sim = verde, Não = vermelho — só quando a resposta começa exatamente
 * assim (ex.: "Sim Obs: ..."); respostas livres ("Nenhuma dor") ficam com a
 * cor padrão. */
export function answerColor(answer: string): string | undefined {
  const trimmed = answer.trim();
  if (/^sim\b/i.test(trimmed)) return "var(--brand)";
  if (/^não\b/i.test(trimmed)) return "var(--danger)";
  return undefined;
}
