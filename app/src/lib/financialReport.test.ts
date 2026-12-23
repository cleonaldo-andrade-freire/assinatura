import { describe, expect, it } from "vitest";
import { brDay, buildMonthlyReport, monthlyReportCsv, type RevenueRow } from "./financialReport";

const rev = (name: string, at: string, description: string, amount: number, paid = true): RevenueRow => ({
  name,
  at,
  rental: false,
  description,
  amount,
  paid,
  paymentMethod: "Pix",
});

describe("financialReport", () => {
  it("brDay usa o fuso de São Paulo e mantém data pura", () => {
    expect(brDay("2026-12-01T01:30:00Z")).toBe("2026-11-30");
    expect(brDay("2026-12-05")).toBe("2026-12-05");
  });

  it("agrupa por paciente e dia, em ordem cronológica, com totais", () => {
    const r = buildMonthlyReport(
      "2026-11",
      "recebido",
      [
        rev("Maria", "2026-11-10T15:00:00Z", "Restauração", 200),
        rev("Ana", "2026-11-03T15:00:00Z", "Limpeza", 150),
        rev("Maria", "2026-11-10T16:00:00Z", "Clareamento", 800),
      ],
      [{ paid_at: "2026-11-05T15:00:00Z", description: "Aluguel", category: "Fixo", payment_method: null, amount: 500 }]
    );
    expect(r.groups.map((g) => [g.name, g.day, g.items.length, g.total])).toEqual([
      ["Ana", "2026-11-03", 1, 150],
      ["Maria", "2026-11-10", 2, 1000],
    ]);
    expect(r.totalRevenue).toBe(1150);
    expect(r.totalExpenses).toBe(500);
    expect(r.balance).toBe(650);
  });

  it("parceria: receita da clínica desconta a parte do parceiro", () => {
    const r = buildMonthlyReport(
      "2026-11",
      "recebido",
      [{ ...rev("Ana", "2026-11-03T15:00:00Z", "Canal", 1000), partnerAmount: 500 }, rev("Bia", "2026-11-04T15:00:00Z", "Limpeza", 200)],
      [{ paid_at: "2026-11-05T15:00:00Z", description: "Luz", category: null, payment_method: null, amount: 100 }]
    );
    expect(r.totalGross).toBe(1200);
    expect(r.totalPartner).toBe(500);
    expect(r.totalRevenue).toBe(700);
    expect(r.balance).toBe(600);
    expect(monthlyReportCsv(r)).toContain("Parte de parceiros");
  });

  it("visão lançado soma o que ainda está em aberto", () => {
    const r = buildMonthlyReport("2026-11", "lancado", [rev("Ana", "2026-11-03T15:00:00Z", "Canal", 900, false)], []);
    expect(r.totalOpen).toBe(900);
    expect(monthlyReportCsv(r)).toContain("Em aberto");
  });

  it("CSV tem BOM, separador ; e total por paciente com mais de um item", () => {
    const r = buildMonthlyReport(
      "2026-11",
      "recebido",
      [rev("Maria", "2026-11-10T15:00:00Z", "A", 200), rev("Maria", "2026-11-10T16:00:00Z", "B", 100)],
      []
    );
    const csv = monthlyReportCsv(r);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("Recebimento;10/11/2026;Maria;A;Pix;200,00");
    expect(csv).toContain(";;;Total Maria;;300,00");
    expect(csv).toContain("Saldo do mês;;300,00");
  });
});
