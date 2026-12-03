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
