import { describe, expect, it } from "vitest";
import { brTime, buildTimeline, busyRanges, dayChipLabel, freeStartTimes, nextDays } from "./mobileAgenda";
import type { Appointment } from "./database.types";

const DAY = "2026-12-10";
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00-03:00`).toISOString();
const BEFORE_DAY = new Date(`${DAY}T06:00:00-03:00`).getTime();

function appt(id: string, hhmm: string, duration = 30, status: Appointment["status"] = "agendado"): Appointment {
  return { id, scheduled_at: at(hhmm), duration_minutes: duration, status } as Appointment;
}

describe("freeStartTimes", () => {
  it("tira os horários ocupados, inclusive a continuação de consulta longa", () => {
    const busy = busyRanges([appt("a", "09:00", 60)], []);
    const free = freeStartTimes(DAY, busy, 30, BEFORE_DAY).map(brTime);
    expect(free).toContain("08:30");
    expect(free).not.toContain("09:00");
    expect(free).not.toContain("09:30");
    expect(free).toContain("10:00");
  });

  it("consulta de 60 min não cabe colada antes de outra", () => {
    const busy = busyRanges([appt("a", "09:00")], []);
    const free = freeStartTimes(DAY, busy, 60, BEFORE_DAY).map(brTime);
    expect(free).toContain("08:00");
    expect(free).not.toContain("08:30");
  });

  it("cancelada libera o horário; a própria consulta é ignorada ao remarcar", () => {
    expect(freeStartTimes(DAY, busyRanges([appt("a", "09:00", 30, "cancelado_paciente")], []), 30, BEFORE_DAY).map(brTime)).toContain("09:00");
    expect(freeStartTimes(DAY, busyRanges([appt("a", "09:00")], [], "a"), 30, BEFORE_DAY).map(brTime)).toContain("09:00");
  });

  it("não oferece horário que já passou nem que termina depois das 21h", () => {
    const now = new Date(`${DAY}T14:10:00-03:00`).getTime();
    const free = freeStartTimes(DAY, [], 60, now).map(brTime);
    expect(free[0]).toBe("14:30");
    expect(free).toContain("20:00");
    expect(free).not.toContain("20:30");
  });

  it("sala alugada ocupa a agenda", () => {
    const free = freeStartTimes(DAY, [{ start: at("14:00"), end: at("16:00") }], 30, BEFORE_DAY).map(brTime);
    expect(free).not.toContain("15:00");
  });
});

describe("buildTimeline", () => {
  it("junta os horários livres seguidos numa faixa só e ordena tudo", () => {
    const items = buildTimeline(DAY, [appt("a", "10:00"), appt("b", "11:00", 30, "cancelado_dentista")], [], BEFORE_DAY);
    expect(items[0]).toMatchObject({ type: "free" });
    expect(brTime((items[0] as { from: string }).from)).toBe("08:00");
    expect(brTime((items[0] as { to: string }).to)).toBe("10:00");
    expect(items[1]).toMatchObject({ type: "appointment" });
    // A cancelada aparece na lista, mas o horário dela continua livre.
    const free = items.filter((i) => i.type === "free").map((i) => brTime((i as { from: string }).from));
    expect(free).toContain("10:30");
    expect(items.some((i) => i.type === "appointment" && i.appointment.id === "b")).toBe(true);
  });

  it("dia que já passou não mostra horário livre", () => {
    const after = new Date(`${DAY}T22:00:00-03:00`).getTime();
    expect(buildTimeline(DAY, [appt("a", "10:00")], [], after).filter((i) => i.type === "free")).toHaveLength(0);
  });
});

describe("dias", () => {
  it("nextDays atravessa o mês e dayChipLabel usa Hoje/Amanhã", () => {
    expect(nextDays("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(dayChipLabel("2026-12-02", "2026-12-02")).toBe("Hoje");
    expect(dayChipLabel("2026-12-03", "2026-12-02")).toBe("Amanhã");
    expect(dayChipLabel("2026-12-04", "2026-12-02")).toMatch(/04\/12$/);
  });
});
