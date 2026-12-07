import type { PrescriptionControlType, PrescriptionItem } from "@/lib/database.types";

/**
 * Como a receita vai sair, pra mostrar antes de emitir (mesma regra de
 * `splitPrescriptionVias` em `lib/prescriptionPdf.ts`): antimicrobiano em
 * receita própria de 2 vias, o resto numa receita comum de 1 via.
 */
export function describePrescriptionVias(items: Pick<PrescriptionItem, "drug_name" | "control_type">[]): {
  common: string[];
  antimicrobial: string[];
} {
  const named = items.filter((i) => i.drug_name.trim());
  return {
    common: named.filter((i) => i.control_type !== "antimicrobiano_retencao").map((i) => i.drug_name.trim()),
    antimicrobial: named.filter((i) => i.control_type === "antimicrobiano_retencao").map((i) => i.drug_name.trim()),
  };
}

export const PRESCRIPTION_CONTROL_LABEL: Record<PrescriptionControlType, string> = {
  comum: "Comum",
  antimicrobiano_retencao: "Antimicrobiano (com retenção de receita)",
  controlado_especial: "Controlado especial",
};

export const PRESCRIPTION_CONTROL_OPTIONS: { value: PrescriptionControlType; label: string }[] = [
  { value: "comum", label: PRESCRIPTION_CONTROL_LABEL.comum },
  { value: "antimicrobiano_retencao", label: PRESCRIPTION_CONTROL_LABEL.antimicrobiano_retencao },
  { value: "controlado_especial", label: PRESCRIPTION_CONTROL_LABEL.controlado_especial },
];

/** Dá pra emitir o antibiótico em documento separado? Só quando há antimicrobiano
 * E mais alguma coisa (remédio comum ou exame) pra ficar no outro documento. */
export function canSplitAntimicrobial(
  items: Pick<PrescriptionItem, "control_type">[],
  examCount: number
): boolean {
  const anti = items.filter((i) => i.control_type === "antimicrobiano_retencao").length;
  return anti > 0 && (anti < items.length || examCount > 0);
}

/**
 * "Emitir antibiótico em documento separado": em vez de um PDF com a receita
 * comum + as 2 vias do antimicrobiano, saem DOIS receituários — um com os
 * remédios comuns e os exames, outro só com o antimicrobiano (1ª e 2ª via
 * juntas, nunca separadas). Serve pro paciente que compra em farmácias
 * diferentes ou não quer deixar retida a receita com os outros remédios.
 * As orientações vão nos dois. Sem o que separar, devolve um documento só.
 */
export function splitAntimicrobialPrescription<I extends Pick<PrescriptionItem, "control_type">, E>(input: {
  items: I[];
  exam_requests: E[];
  notes?: string;
}): { items: I[]; exam_requests: E[]; notes?: string }[] {
  if (!canSplitAntimicrobial(input.items, input.exam_requests.length)) return [input];
  return [
    {
      items: input.items.filter((i) => i.control_type !== "antimicrobiano_retencao"),
      exam_requests: input.exam_requests,
      notes: input.notes,
    },
    {
      items: input.items.filter((i) => i.control_type === "antimicrobiano_retencao"),
      exam_requests: [],
      notes: input.notes,
    },
  ];
}
