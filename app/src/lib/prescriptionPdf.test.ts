import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildPrescriptionPdf, splitPrescriptionVias } from "./prescriptionPdf";
import type { Prescription, PrescriptionItem } from "./database.types";

const item = (drug_name: string, control_type: PrescriptionItem["control_type"] = "comum"): PrescriptionItem => ({
  drug_name,
  dosage: "1 comprimido",
  instructions: "de 8 em 8 horas",
  generic_allowed: false,
  control_type,
});

const COMBO = [item("Tylex 30 mg"), item("Dexametasona 4 mg"), item("Amoxicilina 500 mg", "antimicrobiano_retencao")];

describe("splitPrescriptionVias", () => {
  it("sem antimicrobiano: uma receita só, como antes", () => {
    const s = splitPrescriptionVias([item("Dipirona")], false, true);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ via: null, withNotes: true, isLast: true });
  });

  it("combo: comum (Tylex + Dexa) + antimicrobiano em 1ª e 2ª via", () => {
    const s = splitPrescriptionVias(COMBO, false, true);
    expect(s.map((x) => x.via)).toEqual([null, 1, 2]);
    expect(s[0].items.map((i) => i.drug_name)).toEqual(["Tylex 30 mg", "Dexametasona 4 mg"]);
    expect(s[1].items.map((i) => i.drug_name)).toEqual(["Amoxicilina 500 mg"]);
    expect(s[2].items).toEqual(s[1].items);
    expect(s.map((x) => x.withNotes)).toEqual([true, false, false]);
    expect(s.map((x) => x.isLast)).toEqual([false, false, true]);
  });

  it("só antimicrobiano: as orientações vão nas duas vias", () => {
    const s = splitPrescriptionVias([item("Amoxicilina + Clavulanato", "antimicrobiano_retencao")], false, true);
    expect(s.map((x) => x.via)).toEqual([1, 2]);
    expect(s.map((x) => x.withNotes)).toEqual([true, true]);
  });
});

describe("buildPrescriptionPdf", () => {
  it("combo sai em 3 páginas (comum, 1ª via, 2ª via)", async () => {
    const prescription = {
      id: "p1",
      patient_name: "Paciente Teste",
      patient_cpf: null,
      dentist_name: "Dra. Teste",
      dentist_cro: "1234",
      dentist_cro_uf: "SE",
      created_at: "2026-12-03T13:00:00Z",
      items: COMBO,
      exam_requests: [],
      notes: "Retornar em 7 dias.",
      validation_code: null,
    } as unknown as Prescription;
    const bytes = await buildPrescriptionPdf(prescription, { name: "Clínica" } as never, null, "https://x/validar/1", {
      unsigned: true,
    });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
  });
});
