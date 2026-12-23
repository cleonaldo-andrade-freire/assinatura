import { describe, expect, it } from "vitest";
import { ageFromBirthDate } from "./anamnesisAi";

describe("ageFromBirthDate", () => {
  const now = new Date(2026, 11, 22); // 22/12/2026

  it("conta anos completos (ISO e BR)", () => {
    expect(ageFromBirthDate("1990-12-22", now)).toBe(36);
    expect(ageFromBirthDate("1990-12-23", now)).toBe(35);
    expect(ageFromBirthDate("23/12/1990", now)).toBe(35);
  });

  it("devolve null pra vazio ou formato desconhecido", () => {
    expect(ageFromBirthDate(null, now)).toBeNull();
    expect(ageFromBirthDate("", now)).toBeNull();
    expect(ageFromBirthDate("dez 1990", now)).toBeNull();
    expect(ageFromBirthDate("2030-01-01", now)).toBeNull();
  });
});
