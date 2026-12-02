import { describe, expect, it } from "vitest";
import { mobileTargetFor } from "./MobileAppRedirect";

const ID = "9a746d10-4f1f-4e82-af34-684735823513";

describe("mobileTargetFor", () => {
  it("leva atestado e receituário do painel pro detalhe no app", () => {
    expect(mobileTargetFor(`/dashboard/atestados/${ID}`)).toBe(`/m/docs/certificate/${ID}`);
    expect(mobileTargetFor(`/dashboard/prescricoes/${ID}`)).toBe(`/m/docs/prescription/${ID}`);
  });

  it("deixa a anamnese abrir no painel (links dos avisos do WhatsApp)", () => {
    expect(mobileTargetFor(`/dashboard/anamneses/${ID}`)).toBeNull();
  });

  it("qualquer outra página abre a agenda do app", () => {
    expect(mobileTargetFor("/dashboard")).toBe("/m/agenda");
    expect(mobileTargetFor("/dashboard/agenda")).toBe("/m/agenda");
    expect(mobileTargetFor("/dashboard/atestados")).toBe("/m/agenda");
  });
});
