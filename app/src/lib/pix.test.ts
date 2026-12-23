import { describe, it, expect } from "vitest";
import { crc16, normalizePixKey, pixPayload } from "./pix";

describe("pix", () => {
  it("CRC16-CCITT confere com o vetor de teste padrão", () => {
    expect(crc16("123456789")).toBe("29B1");
  });
  it("gera BR Code com valor, nome sem acento e CRC válido", () => {
    const p = pixPayload({ key: "clinica@exemplo.com", name: "Clínica Sorriso", city: "Aracaju", amount: 350.5, txid: "AB12" });
    expect(p).toContain("BR.GOV.BCB.PIX");
    expect(p).toContain("5406350.50");
    expect(p).toContain("CLINICA SORRISO");
    expect(p).toContain("ARACAJU");
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });
  it("normaliza a chave pelo tipo", () => {
    expect(normalizePixKey("celular", "(79) 99999-1234")).toBe("+5579999991234");
    expect(normalizePixKey("celular", "+55 79 99999-1234")).toBe("+5579999991234");
    expect(normalizePixKey("cpf_cnpj", "123.456.789-01")).toBe("12345678901");
    expect(normalizePixKey("cpf_cnpj", "12.345.678/0001-90")).toBe("12345678000190");
    expect(normalizePixKey("email", "Clinica@Exemplo.com ")).toBe("clinica@exemplo.com");
    expect(normalizePixKey("email", "sem-arroba")).toBeNull();
    expect(normalizePixKey("cpf_cnpj", "123")).toBeNull();
  });
});
