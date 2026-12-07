import { describe, expect, it } from "vitest";
import { canSplitAntimicrobial, splitAntimicrobialPrescription } from "./prescriptionControl";

const comum = { drug_name: "Dipirona", control_type: "comum" as const };
const anti = { drug_name: "Amoxicilina", control_type: "antimicrobiano_retencao" as const };

describe("antibiótico em documento separado", () => {
  it("só separa quando há antimicrobiano e mais alguma coisa", () => {
    expect(canSplitAntimicrobial([comum, anti], 0)).toBe(true);
    expect(canSplitAntimicrobial([anti], 1)).toBe(true);
    expect(canSplitAntimicrobial([anti], 0)).toBe(false);
    expect(canSplitAntimicrobial([comum], 2)).toBe(false);
  });

  it("comum + exames num documento, antimicrobiano no outro, orientações nos dois", () => {
    const parts = splitAntimicrobialPrescription({ items: [comum, anti], exam_requests: [{ name: "Raio-X" }], notes: "Repouso" });
    expect(parts).toHaveLength(2);
    expect(parts[0]).toEqual({ items: [comum], exam_requests: [{ name: "Raio-X" }], notes: "Repouso" });
    expect(parts[1]).toEqual({ items: [anti], exam_requests: [], notes: "Repouso" });
  });

  it("sem o que separar, devolve um documento só", () => {
    const input = { items: [anti], exam_requests: [] };
    expect(splitAntimicrobialPrescription(input)).toEqual([input]);
  });
});
