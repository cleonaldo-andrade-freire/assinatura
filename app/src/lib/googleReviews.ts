/**
 * Regras puras (sem rede, sem banco) dos pedidos de avaliação no Google —
 * testáveis isoladamente. A parte que fala com a API do Google fica em
 * googleBusiness.ts.
 *
 * O Google não deixa um sistema publicar avaliação em nome do paciente: o que
 * fazemos é mandar (envio manual, um a um, pelo WhatsApp da clínica) um link
 * que abre direto a tela "escrever avaliação" do Perfil da Empresa.
 *
 * Regras do Google que este fluxo respeita: o link vai para qualquer paciente
 * atendido (nada de perguntar a nota antes e só mandar para quem gostou —
 * "review gating") e sem brinde/desconto em troca.
 */

/** Marcador do link no texto da mensagem — trocado pelo link de verdade no envio. */
export const REVIEW_LINK_PLACEHOLDER = "{link}";

/** Só links do próprio Google — o paciente é levado direto para ele. */
export function isValidGoogleReviewUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return (
    host === "g.page" ||
    host === "goo.gl" ||
    host === "maps.app.goo.gl" ||
    host === "g.co" ||
    host === "google.com" ||
    host.endsWith(".google.com") ||
    host.endsWith(".google.com.br") ||
    host === "google.com.br"
  );
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? "";
}

/** Marcador do primeiro nome do paciente no texto padrão da clínica. */
export const REVIEW_NAME_PLACEHOLDER = "{nome}";

/** Texto do sistema, quando a clínica não definiu o seu. */
export function systemReviewTemplate(clinicName: string): string {
  return (
    `Olá, ${REVIEW_NAME_PLACEHOLDER}! Obrigado(a) pela confiança no atendimento da ${clinicName}. 😊\n\n` +
    `Se puder, deixe sua avaliação no Google — leva menos de um minuto e ajuda muito outras pessoas a nos conhecerem:\n` +
    `${REVIEW_LINK_PLACEHOLDER}`
  );
}

/** Texto sugerido para um paciente (o da clínica ou o do sistema) — a recepção pode editar antes de enviar. */
export function defaultReviewMessage(patientName: string, clinicName: string, clinicTemplate?: string | null): string {
  const template = clinicTemplate?.trim() || systemReviewTemplate(clinicName);
  const name = firstName(patientName);
  // Sem nome, "Olá, {nome}!" vira "Olá!" em vez de "Olá, !".
  return template.replace(/,\s*\{nome\}/g, name ? `, ${name}` : "").split(REVIEW_NAME_PLACEHOLDER).join(name);
}

/** Coloca o link no lugar do marcador; sem marcador, o link vai no final. */
export function fillReviewMessage(message: string, link: string): string {
  const text = message.trim();
  if (text.includes(REVIEW_LINK_PLACEHOLDER)) return text.split(REVIEW_LINK_PLACEHOLDER).join(link);
  return `${text}\n\n${link}`;
}

/** "ONE".."FIVE" da API do Google → 1..5 (0 se vier algo inesperado). */
export function starRatingToNumber(rating: string | null | undefined): number {
  const map: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
  return (rating && map[rating]) || 0;
}
