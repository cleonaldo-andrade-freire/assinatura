/** Funções de texto do chat clínico, sem dependência de servidor. */

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Troca `term` inteiro (não pedaço de palavra) por "[paciente]", sem ligar pra maiúsculas. */
function replaceWord(text: string, term: string): string {
  return text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, "giu"), "[paciente]");
}

/**
 * Tira da pergunta o que identifica o paciente antes de gravar e de mandar
 * pra IA: nome completo e primeiro nome, CPF, telefone e e-mail. Sobrenome
 * solto fica (muitos são palavras comuns); o aviso na tela cobre o resto.
 */
export function redactIdentifiers(text: string, patientName: string): string {
  let out = text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail]")
    .replace(/(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g, "[número]")
    .replace(/(?<!\d)(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}(?!\d)/g, "[número]");
  const name = patientName.trim().replace(/\s+/g, " ");
  if (name.length >= 3) out = replaceWord(out, name);
  const first = name.split(" ")[0];
  if (first.length >= 3) out = replaceWord(out, first);
  return out;
}

export type ChatInline = { text: string; bold: boolean };
export type ChatBlock = { type: "p"; inline: ChatInline[] } | { type: "ul"; items: ChatInline[][] };

function parseInline(text: string): ChatInline[] {
  return text
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part) => (/^\*\*[^*]+\*\*$/.test(part) ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false }));
}

/** Formatação simples da resposta: parágrafos, listas com "- " e **negrito**. */
export function parseChatText(text: string): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const item = /^[-*•]\s+(.*)$/.exec(line);
    if (item) {
      const last = blocks[blocks.length - 1];
      if (last?.type === "ul") last.items.push(parseInline(item[1]));
      else blocks.push({ type: "ul", items: [parseInline(item[1])] });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    blocks.push({ type: "p", inline: heading ? [{ text: heading[1].replace(/\*\*/g, ""), bold: true }] : parseInline(line) });
  }
  return blocks;
}
