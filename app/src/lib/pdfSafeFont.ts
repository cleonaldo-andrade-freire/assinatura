import type { PDFDocument, PDFFont, StandardFonts } from "pdf-lib";

/**
 * As fontes padrão do PDF (Helvetica, Courier…) só escrevem o conjunto
 * WinAnsi. Qualquer caractere fora dele (ex.: o "ı" turco que o ditado por
 * voz + IA colocou numa evolução — "Kızı") fazia o pdf-lib lançar
 * `WinAnsi cannot encode "ı"` e a assinatura do paciente falhava inteira.
 *
 * `embedStandardFont` embute a fonte e troca, antes de escrever ou medir, cada
 * caractere impossível pelo equivalente sem acento (ı→i, ł→l, ő→o…), ou por
 * "?" quando não há equivalente (emoji etc.). O resto do texto fica intacto.
 */
export async function embedStandardFont(doc: PDFDocument, name: StandardFonts): Promise<PDFFont> {
  const font = await doc.embedFont(name);
  const supported = new Set(font.getCharacterSet());
  const sanitize = (text: string) => sanitizeForCharset(text, supported);

  const encodeText = font.encodeText.bind(font);
  const widthOfTextAtSize = font.widthOfTextAtSize.bind(font);
  font.encodeText = (text: string) => encodeText(sanitize(text));
  font.widthOfTextAtSize = (text: string, size: number) => widthOfTextAtSize(sanitize(text), size);
  return font;
}

const MANUAL: Record<string, string> = {
  "ı": "i", "İ": "I", "ł": "l", "Ł": "L", "đ": "d", "Đ": "D", "ħ": "h", "Ħ": "H",
  "‐": "-", "‑": "-", "‒": "-", "−": "-", "′": "'", "″": '"', " ": " ", " ": " ", "​": "",
};

export function sanitizeForCharset(text: string, supported: Set<number>): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    // Controles (\n, \t…) seguem como estão — o pdf-lib já trata quebras de linha.
    if (cp < 0x20 || supported.has(cp)) {
      out += ch;
      continue;
    }
    if (ch in MANUAL) {
      out += MANUAL[ch];
      continue;
    }
    const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
    if (base && [...base].every((c) => supported.has(c.codePointAt(0)!))) {
      out += base;
      continue;
    }
    // Emoji e modificadores invisíveis: some; o resto vira "?".
    out += /\p{Extended_Pictographic}|[️‍]/u.test(ch) ? "" : "?";
  }
  return out;
}
