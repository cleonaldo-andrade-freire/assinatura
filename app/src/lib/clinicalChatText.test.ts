import { describe, expect, it } from "vitest";
import { parseChatText, redactIdentifiers } from "./clinicalChatText";

describe("redactIdentifiers", () => {
  it("tira nome completo e primeiro nome, sem ligar pra maiúsculas", () => {
    expect(redactIdentifiers("Maria da Silva é alérgica. A maria pode tomar?", "Maria da Silva")).toBe(
      "[paciente] é alérgica. A [paciente] pode tomar?"
    );
  });

  it("não mexe em pedaço de palavra nem em sobrenome solto", () => {
    expect(redactIdentifiers("analgésico pra dor nas costas", "Ana Costa")).toBe("analgésico pra dor nas costas");
    expect(redactIdentifiers("dor após José e joséfina", "José Lima")).toBe("dor após [paciente] e joséfina");
  });

  it("tira CPF, telefone e e-mail", () => {
    expect(redactIdentifiers("cpf 123.456.789-09, tel (11) 98765-4321, a.b@x.com.br", "Zé")).toBe("cpf [número], tel [número], [e-mail]");
  });

  it("preserva doses", () => {
    const t = "amoxicilina 500 mg de 8/8h por 7 dias, 1.000.000 UI, 875 mg + 125 mg";
    expect(redactIdentifiers(t, "João Souza")).toBe(t);
  });
});

describe("parseChatText", () => {
  it("separa parágrafo, lista e negrito", () => {
    expect(parseChatText("Use **clindamicina**.\n\n- um\n- dois")).toEqual([
      { type: "p", inline: [{ text: "Use ", bold: false }, { text: "clindamicina", bold: true }, { text: ".", bold: false }] },
      { type: "ul", items: [[{ text: "um", bold: false }], [{ text: "dois", bold: false }]] },
    ]);
  });

  it("título vira parágrafo em negrito", () => {
    expect(parseChatText("## Dose")).toEqual([{ type: "p", inline: [{ text: "Dose", bold: true }] }]);
  });
});
