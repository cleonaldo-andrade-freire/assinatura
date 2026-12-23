import { describe, it, expect } from "vitest";
import { clinicShare, debitClinicAmount, defaultClinicAmount, splitClinicAmount } from "./partnerShare";

describe("partnerShare", () => {
  it("sem parceria a receita é o valor integral", () => {
    expect(clinicShare({ amount: 500, clinic_amount: null })).toBe(500);
    expect(clinicShare({ amount: "500.00", clinic_amount: "250.00" })).toBe(250);
  });
  it("valor padrão pelo percentual", () => {
    expect(defaultClinicAmount(1500, 50)).toBe(750);
    expect(defaultClinicAmount(999.99, 40)).toBe(400);
  });
  it("pagamento parcial divide a parte da clínica na mesma proporção", () => {
    expect(splitClinicAmount(1000, 500, 300)).toEqual({ paid: 150, remainder: 350 });
    expect(splitClinicAmount(1000, null, 300)).toEqual({ paid: null, remainder: null });
    const s = splitClinicAmount(100, 33.33, 33.33);
    expect(Math.round(((s.paid ?? 0) + (s.remainder ?? 0)) * 100)).toBe(3333);
  });
  it("débito novo só leva parte da clínica com parceiro", () => {
    expect(debitClinicAmount({ price: 800, clinic_amount: 400, partner_id: "p" })).toBe(400);
    expect(debitClinicAmount({ price: 800, clinic_amount: 400, partner_id: null })).toBeNull();
    expect(debitClinicAmount({ price: 300, clinic_amount: 400, partner_id: "p" })).toBe(300);
  });
});
