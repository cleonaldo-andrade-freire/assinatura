import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { embedStandardFont } from "@/lib/pdfSafeFont";
import { drawClinicLetterhead, reasonToWords, wrapReasonWords, wrapText, type LetterheadClinic } from "@/lib/pdfTextLayout";
import { formatTimestampBR } from "@/lib/date";
import { drawValidationFooter } from "@/lib/pdfValidationFooter";
import { drawUnsignedSignatureBox } from "@/lib/pdfUnsignedNotice";
import { isExamsOnly, prescriptionDocTitle } from "@/lib/prescriptionExams";
import type { Prescription, PrescriptionItem } from "@/lib/database.types";

const MARGIN = 48;
const PAGE_WIDTH = 595.28; // A4, em pt
const PAGE_HEIGHT = 841.89;
// Reserva espaço pro QR/código de validação (ver `pdfValidationFooter.ts`) e,
// abaixo dele, pro carimbo de assinatura (ver mockProvider.ts).
const BOTTOM_LIMIT = 175;

interface LogoImage {
  bytes: Uint8Array;
  format: "png" | "jpg";
}

/**
 * Monta o PDF da prescrição do zero, no servidor — mesmo desenho de
 * `certificatePdf.ts` (quem assina é o dentista/sistema, não o paciente).
 * Retorna os bytes **sem** assinatura — o carimbo entra depois, via
 * `SignatureProvider.sign()`.
 */
export async function buildPrescriptionPdf(
  prescription: Prescription,
  clinicInfo: LetterheadClinic,
  logo: LogoImage | null,
  validationUrl: string,
  options?: { unsigned?: boolean }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await embedStandardFont(doc, StandardFonts.Helvetica);
  const bold = await embedStandardFont(doc, StandardFonts.HelveticaBold);
  const italic = await embedStandardFont(doc, StandardFonts.HelveticaOblique);
  const contentWidth = PAGE_WIDTH - MARGIN * 2;
  const allExamRequests = prescription.exam_requests ?? [];
  let logoImage: Awaited<ReturnType<PDFDocument["embedPng"]>> | null = null;
  if (logo) {
    try {
      logoImage = logo.format === "png" ? await doc.embedPng(logo.bytes) : await doc.embedJpg(logo.bytes);
    } catch {
      // Sem logo no PDF nesse caso — mesma tolerância de AssinaturaClient.tsx.
    }
  }

  let page: PDFPage = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - 60;

  function ensureSpace(needed: number) {
    if (y - needed < BOTTOM_LIMIT) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - 60;
    }
  }

  const sections = splitPrescriptionVias(prescription.items, allExamRequests.length > 0, !!prescription.notes);
  for (const [sectionIndex, section] of sections.entries()) {
    if (sectionIndex > 0) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - 60;
    }
    await drawSection(section);
  }

  return doc.save();

  async function drawSection(section: PrescriptionViaSection) {
  const items = section.items;
  const examRequests = section.withExams ? allExamRequests : [];
  const notes = section.withNotes ? prescription.notes : null;

  if (logoImage) {
    const dim = logoImage.scale(38 / logoImage.height);
    page.drawImage(logoImage, {
      x: PAGE_WIDTH - MARGIN - dim.width,
      y: PAGE_HEIGHT - 64,
      width: dim.width,
      height: dim.height,
    });
  }

  page.drawText(section.via ? "Receituário de Antimicrobiano" : prescriptionDocTitle({ items, exam_requests: examRequests }), {
    x: MARGIN,
    y,
    size: 16,
    font: bold,
    color: rgb(0.1, 0.1, 0.1),
  });
  y -= 20;
  if (section.via) {
    page.drawText(section.via === 1 ? "1ª VIA — RETENÇÃO DA FARMÁCIA" : "2ª VIA — PACIENTE", {
      x: MARGIN,
      y,
      size: 11,
      font: bold,
      color: rgb(0.55, 0.1, 0.1),
    });
    y -= 18;
  }
  y = drawClinicLetterhead(page, MARGIN, y, font, clinicInfo);

  function field(label: string, value: string) {
    ensureSpace(16);
    page.drawText(label, { x: MARGIN, y, size: 11, font: bold, color: rgb(0.08, 0.08, 0.08) });
    const labelWidth = bold.widthOfTextAtSize(`${label} `, 11);
    page.drawText(value, { x: MARGIN + labelWidth, y, size: 11, font, color: rgb(0.08, 0.08, 0.08) });
    y -= 16;
  }

  field("Paciente:", prescription.patient_name);
  if (prescription.patient_cpf) field("CPF:", prescription.patient_cpf);
  field(
    "Dentista responsável:",
    `${prescription.dentist_name} — CRO ${prescription.dentist_cro}/${prescription.dentist_cro_uf}`
  );
  field("Data de emissão:", formatTimestampBR(prescription.created_at));

  ensureSpace(20);
  y -= 6;
  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: PAGE_WIDTH - MARGIN, y },
    thickness: 1,
    color: rgb(0.86, 0.86, 0.86),
  });
  y -= 24;

  function drawWrapped(lines: string[], font: PDFFont, size: number, lineHeight: number, color = rgb(0.08, 0.08, 0.08)) {
    for (const line of lines) {
      ensureSpace(lineHeight);
      page.drawText(line, { x: MARGIN, y, size, font, color });
      y -= lineHeight;
    }
  }

  items.forEach((item, i) => {
    ensureSpace(15);
    const heading = `${i + 1}. ${item.drug_name}`;
    drawWrapped(wrapText(heading, bold, 11.5, contentWidth), bold, 11.5, 15);

    const detail = [item.dosage, item.instructions].filter(Boolean).join(" — ");
    if (detail) drawWrapped(wrapText(detail, font, 10.5, contentWidth - 14), font, 10.5, 14);

    if (item.generic_allowed) {
      drawWrapped(["Aceita substituição por medicamento genérico."], italic, 9.5, 13, rgb(0.4, 0.4, 0.4));
    }
    if (item.control_type === "antimicrobiano_retencao") {
      drawWrapped(["Sujeito a retenção de receita."], italic, 9.5, 13, rgb(0.4, 0.4, 0.4));
    }
    y -= 8;
  });

  if (examRequests.length > 0) {
    // Divisória só quando veio lista de medicamentos antes — num documento
    // só de exames a linha do cabeçalho de dados já serve de separador.
    if (items.length > 0) {
      ensureSpace(24);
      y -= 4;
      page.drawLine({
        start: { x: MARGIN, y },
        end: { x: PAGE_WIDTH - MARGIN, y },
        thickness: 1,
        color: rgb(0.86, 0.86, 0.86),
      });
      y -= 20;
    }

    if (!isExamsOnly({ items, exam_requests: examRequests })) {
      ensureSpace(16);
      page.drawText("Solicitação de exames", { x: MARGIN, y, size: 12, font: bold, color: rgb(0.08, 0.08, 0.08) });
      y -= 18;
    }

    examRequests.forEach((exam, i) => {
      ensureSpace(15);
      drawWrapped(wrapText(`${i + 1}. ${exam.name}`, bold, 11.5, contentWidth), bold, 11.5, 15);
      if (exam.notes) {
        drawWrapped(wrapText(exam.notes, font, 10.5, contentWidth - 14), font, 10.5, 14);
      }
      y -= 8;
    });
  }

  if (notes) {
    ensureSpace(20);
    y -= 4;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 1,
      color: rgb(0.86, 0.86, 0.86),
    });
    y -= 22;

    // Dados vindos de placeholders (nome, CPF, data) saem em negrito, mesmo
    // mecanismo do atestado — ver `lib/documentReason.ts`.
    const notesValues: Record<string, string> = {
      paciente_nome: prescription.patient_name,
      paciente_cpf: prescription.patient_cpf ?? "",
      data_emissao: formatTimestampBR(prescription.created_at),
    };
    const notesWords = reasonToWords(notes, notesValues);
    const spaceWidth = font.widthOfTextAtSize(" ", 11);
    for (const line of wrapReasonWords(notesWords, font, bold, 11, contentWidth)) {
      ensureSpace(15);
      let x = MARGIN;
      for (const word of line) {
        const wordFont = word.bold ? bold : font;
        page.drawText(word.text, { x, y, size: 11, font: wordFont, color: rgb(0.08, 0.08, 0.08) });
        x += wordFont.widthOfTextAtSize(word.text, 11) + spaceWidth;
      }
      y -= 15;
    }
  }

  y -= 10;
  const declText = options?.unsigned
    ? "Este documento não possui assinatura digital ICP-Brasil. Para ter validade, precisa da assinatura e do " +
      "carimbo manuais do(a) profissional responsável, como qualquer receituário em papel. Uma versão assinada " +
      "digitalmente pode ser gerada depois, pelo computador, sobre este mesmo registro."
    : section.isLast
      ? "Documento emitido eletronicamente pelo sistema da clínica. A área reservada abaixo é preenchida " +
        "pelo provedor de assinatura digital do dentista responsável."
      : "Documento emitido eletronicamente pelo sistema da clínica e assinado digitalmente pelo dentista " +
        "responsável — o carimbo da assinatura digital, que vale para todas as vias, está na última página.";
  drawWrapped(wrapText(declText, italic, 9, contentWidth), italic, 9, 12, rgb(0.4, 0.4, 0.4));

  if (prescription.validation_code) {
    await drawValidationFooter(doc, page, font, bold, MARGIN, validationUrl, prescription.validation_code);
  }

  // Cada via sai com o próprio quadro pra assinatura e carimbo manuais.
  if (options?.unsigned) {
    drawUnsignedSignatureBox(page, font, bold, MARGIN, prescription.dentist_name, `CRO ${prescription.dentist_cro}/${prescription.dentist_cro_uf}`);
  }
  }
}

export interface PrescriptionViaSection {
  items: PrescriptionItem[];
  /** null = receita comum (1 via); 1 ou 2 = via do receituário de antimicrobiano. */
  via: 1 | 2 | null;
  withExams: boolean;
  withNotes: boolean;
  isLast: boolean;
}

/**
 * Separa a prescrição pelas vias que cada medicamento exige (RDC 20/2011):
 * antimicrobiano sai num receituário próprio em 2 vias (a 1ª fica retida na
 * farmácia, a 2ª com o paciente); o resto sai numa receita comum de 1 via —
 * assim o paciente não perde a receita dos outros remédios quando a farmácia
 * retém a do antibiótico. Sem antimicrobiano, fica tudo como antes (1 via).
 * Exames vão na receita comum; orientações vão na comum ou, se não houver,
 * nas duas vias do antimicrobiano.
 */
export function splitPrescriptionVias(
  items: PrescriptionItem[],
  hasExams: boolean,
  hasNotes: boolean
): PrescriptionViaSection[] {
  const antimicrobials = items.filter((i) => i.control_type === "antimicrobiano_retencao");
  const common = items.filter((i) => i.control_type !== "antimicrobiano_retencao");
  if (antimicrobials.length === 0) {
    return [{ items, via: null, withExams: hasExams, withNotes: hasNotes, isLast: true }];
  }
  const sections: PrescriptionViaSection[] = [];
  const hasCommon = common.length > 0 || hasExams;
  if (hasCommon) sections.push({ items: common, via: null, withExams: hasExams, withNotes: hasNotes, isLast: false });
  for (const via of [1, 2] as const) {
    sections.push({ items: antimicrobials, via, withExams: false, withNotes: !hasCommon && hasNotes, isLast: via === 2 });
  }
  return sections;
}
