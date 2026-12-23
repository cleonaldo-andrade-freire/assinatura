/**
 * Parcerias (migration 086): o paciente paga o valor integral, mas a receita
 * da clínica é só a parte dela (`clinic_amount`, em R$). Nulo = 100% da clínica.
 */

const cents = (v: number) => Math.round(v * 100);

/** Quanto do débito é receita da clínica. */
export function clinicShare(d: { amount: number | string; clinic_amount?: number | string | null }): number {
  return d.clinic_amount == null ? Number(d.amount) : Number(d.clinic_amount);
}

/** Valor da clínica pré-preenchido a partir do percentual padrão do parceiro. */
export function defaultClinicAmount(price: number, clinicPct: number): number {
  return Math.round(price * clinicPct) / 100;
}

/**
 * Pagamento parcial divide o débito: a parte da clínica é dividida na mesma
 * proporção do valor pago. Sem parceria (clinicAmount nulo) fica nulo nos dois.
 */
export function splitClinicAmount(
  amount: number,
  clinicAmount: number | null,
  received: number
): { paid: number | null; remainder: number | null } {
  if (clinicAmount == null) return { paid: null, remainder: null };
  const total = cents(amount);
  if (total <= 0) return { paid: clinicAmount, remainder: 0 };
  const paidCents = Math.round((cents(clinicAmount) * cents(received)) / total);
  return { paid: paidCents / 100, remainder: (cents(clinicAmount) - paidCents) / 100 };
}

/** Parte da clínica de um débito novo de um tratamento (nula sem parceria). */
export function debitClinicAmount(t: { price: number; clinic_amount: number | null; partner_id: string | null }): number | null {
  if (!t.partner_id || t.clinic_amount == null) return null;
  return Math.min(Number(t.clinic_amount), Number(t.price));
}
