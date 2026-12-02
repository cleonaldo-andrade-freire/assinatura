import { describe, expect, it } from "vitest";
import { monthLabel, percentChange, resolveMonth, shiftMonth } from "./mobileFinance";

describe("mobileFinance", () => {
  it("resolveMonth aceita mês válido, recusa futuro e lixo", () => {
    expect(resolveMonth("2026-10", "2026-12-02")).toBe("2026-10");
    expect(resolveMonth("2027-01", "2026-12-02")).toBe("2026-12");
    expect(resolveMonth("2026-13", "2026-12-02")).toBe("2026-12");
    expect(resolveMonth(undefined, "2026-12-02")).toBe("2026-12");
  });

  it("shiftMonth atravessa a virada do ano", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });

  it("monthLabel em português com maiúscula", () => {
    expect(monthLabel("2026-12")).toBe("Dezembro de 2026");
  });

  it("percentChange sem base devolve null", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(10, 0)).toBeNull();
  });
});
