import { describe, expect, it } from "vitest";
import { groupReceivedEntries, monthLabel, percentChange, resolveMonth, shiftMonth } from "./mobileFinance";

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

const entry = (name: string, date: string, description: string, amount: number, rental = false) => ({
  name,
  date,
  amount,
  rental,
  items: [{ description, amount }],
});

describe("groupReceivedEntries", () => {
  it("junta os tratamentos do mesmo paciente no mesmo dia, com o total", () => {
    const out = groupReceivedEntries([
      entry("Ana", "2026-12-02T15:00:00Z", "Restauração", 200),
      entry("Ana", "2026-12-02T15:00:01Z", "Limpeza", 150),
      entry("Bruno", "2026-12-03T15:00:00Z", "Extração", 300),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0].name).toBe("Bruno"); // mais recente primeiro
    expect(out[1]).toMatchObject({ name: "Ana", amount: 350 });
    expect(out[1].items.map((i) => i.description)).toEqual(["Restauração", "Limpeza"]);
  });

  it("mesmo paciente em dias diferentes fica separado (dia de São Paulo)", () => {
    const out = groupReceivedEntries([
      entry("Ana", "2026-12-02T02:00:00Z", "A", 10), // 01/12 em São Paulo
      entry("Ana", "2026-12-02T15:00:00Z", "B", 20),
    ]);
    expect(out).toHaveLength(2);
  });

  it("não altera os itens de entrada ao agrupar", () => {
    const a = entry("Ana", "2026-12-02T15:00:00Z", "A", 10);
    groupReceivedEntries([a, entry("Ana", "2026-12-02T16:00:00Z", "B", 20)]);
    expect(a.items).toHaveLength(1);
    expect(a.amount).toBe(10);
  });
});
