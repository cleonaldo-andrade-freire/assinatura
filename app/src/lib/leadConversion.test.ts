import { describe, expect, it } from "vitest";
import { computeLeadConversions, phoneKey } from "./leadConversion";

const NOW = new Date("2026-12-02T12:00:00Z");
const lead = (id: string, phone: string, created_at: string) => ({ id, patient_phone: phone, created_at });
const appt = (phone: string, status: string, scheduled_at: string, created_at: string) => ({
  patient_phone: phone,
  status,
  scheduled_at,
  created_at,
});

describe("phoneKey", () => {
  it("unifica com/sem 9º dígito e com/sem DDI", () => {
    expect(phoneKey("557998318114")).toBe("5579998318114");
    expect(phoneKey("5579998318114")).toBe("5579998318114");
    expect(phoneKey("(79) 99831-8114")).toBe("5579998318114");
  });
});

describe("computeLeadConversions", () => {
  it("lead sem 9º dígito converte com agendamento salvo com 9º dígito", () => {
    const map = computeLeadConversions(
      [lead("l1", "557998318114", "2026-11-01T10:00:00Z")],
      [appt("5579998318114", "atendido", "2026-11-10T13:00:00Z", "2026-11-02T10:00:00Z")],
      NOW
    );
    expect(map.get("l1")).toEqual({ kind: "atendido", appointmentAt: "2026-11-10T13:00:00Z" });
  });

  it("agendamento futuro = agendado; passado sem baixa = agendou", () => {
    const map = computeLeadConversions(
      [lead("a", "5579900000001", "2026-11-01T10:00:00Z"), lead("b", "5579900000002", "2026-11-01T10:00:00Z")],
      [
        appt("5579900000001", "confirmado", "2026-12-10T13:00:00Z", "2026-11-02T10:00:00Z"),
        appt("5579900000002", "agendado", "2026-11-20T13:00:00Z", "2026-11-02T10:00:00Z"),
      ],
      NOW
    );
    expect(map.get("a")?.kind).toBe("agendado");
    expect(map.get("b")?.kind).toBe("agendou");
  });

  it("cancelado e faltou não contam; agendamento anterior ao lead também não", () => {
    const map = computeLeadConversions(
      [lead("l1", "5579900000001", "2026-11-05T10:00:00Z")],
      [
        appt("5579900000001", "cancelado_paciente", "2026-12-10T13:00:00Z", "2026-11-06T10:00:00Z"),
        appt("5579900000001", "faltou", "2026-11-20T13:00:00Z", "2026-11-06T10:00:00Z"),
        appt("5579900000001", "atendido", "2026-10-20T13:00:00Z", "2026-10-01T10:00:00Z"),
      ],
      NOW
    );
    expect(map.has("l1")).toBe(false);
  });

  it("atendido tem prioridade sobre agendado futuro", () => {
    const map = computeLeadConversions(
      [lead("l1", "5579900000001", "2026-11-01T10:00:00Z")],
      [
        appt("5579900000001", "agendado", "2026-12-20T13:00:00Z", "2026-11-25T10:00:00Z"),
        appt("5579900000001", "atendido", "2026-11-10T13:00:00Z", "2026-11-02T10:00:00Z"),
      ],
      NOW
    );
    expect(map.get("l1")?.kind).toBe("atendido");
  });

  it("agendamento vai pro lead mais recente do mesmo telefone criado antes dele", () => {
    const map = computeLeadConversions(
      [lead("velho", "5579900000001", "2026-09-01T10:00:00Z"), lead("novo", "5579900000001", "2026-11-01T10:00:00Z")],
      [appt("5579900000001", "atendido", "2026-11-10T13:00:00Z", "2026-11-02T10:00:00Z")],
      NOW
    );
    expect(map.has("velho")).toBe(false);
    expect(map.get("novo")?.kind).toBe("atendido");
  });
});
