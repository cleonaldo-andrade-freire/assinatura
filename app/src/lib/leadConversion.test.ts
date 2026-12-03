import { describe, expect, it } from "vitest";
import { computeLeadConversions, conversionMonthKey, conversionMonthLabel, phoneKey } from "./leadConversion";

const NOW = new Date("2026-12-02T12:00:00Z");
const lead = (id: string, phone: string, created_at: string) => ({ id, patient_phone: phone, created_at });
const appt = (phone: string, status: string, scheduled_at: string, created_at: string) => ({
  patient_phone: phone,
  status,
  scheduled_at,
  created_at,
});
const conv = (...args: Parameters<typeof computeLeadConversions>) => computeLeadConversions(...args).conversions;

describe("phoneKey", () => {
  it("unifica com/sem 9º dígito e com/sem DDI", () => {
    expect(phoneKey("557998318114")).toBe("5579998318114");
    expect(phoneKey("5579998318114")).toBe("5579998318114");
    expect(phoneKey("(79) 99831-8114")).toBe("5579998318114");
  });
});

describe("conversionMonthKey", () => {
  it("usa o fuso de São Paulo na virada do mês", () => {
    expect(conversionMonthKey("2026-12-01T02:00:00Z")).toBe("2026-11");
    expect(conversionMonthKey("2026-12-01T03:00:00Z")).toBe("2026-12");
    expect(conversionMonthLabel("2026-11")).toBe("novembro de 2026");
  });
});

describe("computeLeadConversions", () => {
  it("lead sem 9º dígito converte com agendamento salvo com 9º dígito", () => {
    const map = conv(
      [lead("l1", "557998318114", "2026-11-01T10:00:00Z")],
      [appt("5579998318114", "atendido", "2026-11-10T13:00:00Z", "2026-11-02T10:00:00Z")],
      NOW
    );
    expect(map.get("l1")).toEqual({ kind: "atendido", appointmentAt: "2026-11-10T13:00:00Z", month: "2026-11" });
  });

  it("primeiro agendamento futuro = agendado; passado sem baixa = agendou", () => {
    const map = conv(
      [lead("a", "5579900000001", "2026-11-01T10:00:00Z"), lead("b", "5579900000002", "2026-11-01T10:00:00Z")],
      [
        appt("5579900000001", "confirmado", "2026-12-10T13:00:00Z", "2026-11-02T10:00:00Z"),
        appt("5579900000002", "agendado", "2026-11-20T13:00:00Z", "2026-11-02T10:00:00Z"),
      ],
      NOW
    );
    expect(map.get("a")?.kind).toBe("agendado");
    expect(map.get("a")?.month).toBe("2026-12");
    expect(map.get("b")?.kind).toBe("agendou");
  });

  it("cancelado e faltou não contam", () => {
    const map = conv(
      [lead("l1", "5579900000001", "2026-11-05T10:00:00Z")],
      [
        appt("5579900000001", "cancelado_paciente", "2026-12-10T13:00:00Z", "2026-11-06T10:00:00Z"),
        appt("5579900000001", "faltou", "2026-11-20T13:00:00Z", "2026-11-06T10:00:00Z"),
      ],
      NOW
    );
    expect(map.has("l1")).toBe(false);
  });

  it("quem já tinha agendamento antes do primeiro contato já era paciente: não converte", () => {
    const { conversions, newContacts } = computeLeadConversions(
      [lead("l1", "5579900000001", "2026-11-05T10:00:00Z")],
      [
        appt("5579900000001", "atendido", "2026-10-20T13:00:00Z", "2026-10-01T10:00:00Z"),
        appt("5579900000001", "agendado", "2026-12-20T13:00:00Z", "2026-11-06T10:00:00Z"),
      ],
      NOW
    );
    expect(conversions.has("l1")).toBe(false);
    expect(newContacts).toBe(0);
  });

  it("paciente que volta a chamar não converte de novo; a data é a do PRIMEIRO agendamento", () => {
    const map = conv(
      [lead("primeiro", "5579900000001", "2026-09-01T10:00:00Z"), lead("volta", "5579900000001", "2026-11-01T10:00:00Z")],
      [
        appt("5579900000001", "atendido", "2026-09-10T13:00:00Z", "2026-09-02T10:00:00Z"),
        appt("5579900000001", "atendido", "2026-11-10T13:00:00Z", "2026-11-02T10:00:00Z"),
      ],
      NOW
    );
    expect(map.get("primeiro")).toEqual({ kind: "atendido", appointmentAt: "2026-09-10T13:00:00Z", month: "2026-09" });
    expect(map.has("volta")).toBe(false);
  });

  it("primeiro agendamento só depois do segundo contato: converte o segundo lead", () => {
    const { conversions, newContacts } = computeLeadConversions(
      [lead("sumiu", "5579900000001", "2026-09-01T10:00:00Z"), lead("voltou", "5579900000001", "2026-11-01T10:00:00Z")],
      [appt("5579900000001", "atendido", "2026-11-10T13:00:00Z", "2026-11-02T10:00:00Z")],
      NOW
    );
    expect(conversions.has("sumiu")).toBe(false);
    expect(conversions.get("voltou")?.kind).toBe("atendido");
    expect(newContacts).toBe(1);
  });

  it("selo segue o primeiro agendamento, mesmo havendo um atendido depois", () => {
    const map = conv(
      [lead("l1", "5579900000001", "2026-11-01T10:00:00Z")],
      [
        appt("5579900000001", "agendado", "2026-11-05T13:00:00Z", "2026-11-02T10:00:00Z"),
        appt("5579900000001", "atendido", "2026-11-20T13:00:00Z", "2026-11-06T10:00:00Z"),
      ],
      NOW
    );
    expect(map.get("l1")).toEqual({ kind: "agendou", appointmentAt: "2026-11-05T13:00:00Z", month: "2026-11" });
  });
});
