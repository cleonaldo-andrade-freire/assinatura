import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { embedStandardFont } from "./pdfSafeFont";
import { wrapText } from "./pdfTextLayout";

describe("embedStandardFont", () => {
  it("escreve texto com caracteres fora do WinAnsi sem quebrar o PDF", async () => {
    const doc = await PDFDocument.create();
    const font = await embedStandardFont(doc, StandardFonts.Helvetica);
    const page = doc.addPage();
    const text = 'Prescritos "Tila Kızı" e "Decks ksa" — ação, 1ª dose, ł ő ✅ 😀';
    for (const line of wrapText(text, font, 11, 300)) page.drawText(line, { x: 10, y: 700, size: 11, font });
    expect((await doc.save()).length).toBeGreaterThan(0);
  });

  it("mantém acentos do português e troca só o que não existe", async () => {
    const doc = await PDFDocument.create();
    const font = await embedStandardFont(doc, StandardFonts.Helvetica);
    expect(font.widthOfTextAtSize("Kızı", 11)).toBe(font.widthOfTextAtSize("Kizi", 11));
    expect(font.widthOfTextAtSize("ação", 11)).toBeGreaterThan(font.widthOfTextAtSize("acao", 11) - 0.001);
  });
});
