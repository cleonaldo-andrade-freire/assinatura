import { describe, expect, it, beforeAll } from "vitest";
import { defaultReviewMessage, fillReviewMessage, isValidGoogleReviewUrl, starRatingToNumber, REVIEW_LINK_PLACEHOLDER } from "./googleReviews";
import { reviewBelongsTo, signState, verifyState } from "./googleBusiness";

describe("isValidGoogleReviewUrl", () => {
  it("aceita links do Google", () => {
    expect(isValidGoogleReviewUrl("https://g.page/r/CffRtvUQakrrEBM/review")).toBe(true);
    expect(isValidGoogleReviewUrl("https://search.google.com/local/writereview?placeid=abc")).toBe(true);
    expect(isValidGoogleReviewUrl("https://maps.app.goo.gl/xyz")).toBe(true);
  });
  it("recusa http, outros domínios e imitações", () => {
    expect(isValidGoogleReviewUrl("http://g.page/r/x/review")).toBe(false);
    expect(isValidGoogleReviewUrl("https://evil.com/g.page")).toBe(false);
    expect(isValidGoogleReviewUrl("https://google.com.evil.com/x")).toBe(false);
    expect(isValidGoogleReviewUrl("https://notgoogle.com/x")).toBe(false);
    expect(isValidGoogleReviewUrl("não é link")).toBe(false);
  });
});

describe("mensagem", () => {
  it("usa o primeiro nome e o marcador do link", () => {
    const msg = defaultReviewMessage("Maria da Silva", "Clínica X");
    expect(msg).toContain("Olá, Maria!");
    expect(msg).toContain("Clínica X");
    expect(msg).toContain(REVIEW_LINK_PLACEHOLDER);
  });
  it("troca o marcador pelo link", () => {
    expect(fillReviewMessage("Avalie: {link}", "https://x/avaliar/1")).toBe("Avalie: https://x/avaliar/1");
  });
  it("sem marcador, põe o link no final", () => {
    expect(fillReviewMessage("Avalie a gente!", "https://x/a")).toBe("Avalie a gente!\n\nhttps://x/a");
  });
});

describe("starRatingToNumber", () => {
  it("converte as notas do Google", () => {
    expect(starRatingToNumber("FIVE")).toBe(5);
    expect(starRatingToNumber("ONE")).toBe(1);
    expect(starRatingToNumber("STAR_RATING_UNSPECIFIED")).toBe(0);
    expect(starRatingToNumber(undefined)).toBe(0);
  });
});

describe("googleBusiness", () => {
  beforeAll(() => {
    process.env.GOOGLE_CLIENT_SECRET = "segredo-de-teste";
  });

  it("state assinado volta igual e recusa adulteração", () => {
    const state = signState("clinic-1", "user-1");
    expect(verifyState(state)).toEqual({ clinicId: "clinic-1", userId: "user-1" });
    const [payload, sig] = state.split(".");
    const forged = Buffer.from(JSON.stringify({ c: "clinic-2", u: "user-1", t: Date.now() })).toString("base64url");
    expect(verifyState(`${forged}.${sig}`)).toBeNull();
    expect(verifyState(`${payload}.xxx`)).toBeNull();
    expect(verifyState("lixo")).toBeNull();
  });

  it("só aceita responder avaliação do perfil conectado", () => {
    expect(reviewBelongsTo("accounts/1/locations/2/reviews/abc", "accounts/1", "locations/2")).toBe(true);
    expect(reviewBelongsTo("accounts/1/locations/3/reviews/abc", "accounts/1", "locations/2")).toBe(false);
    expect(reviewBelongsTo("accounts/9/locations/2/reviews/abc", "accounts/1", "locations/2")).toBe(false);
    expect(reviewBelongsTo("accounts/1/locations/2/reviews/abc/../x", "accounts/1", "locations/2")).toBe(false);
  });
});

describe("texto padrão da clínica", () => {
  const tpl = "Olá, {nome}! Obrigado(a) pela confiança no atendimento da Dra. Ewerjane Ribeiro, da ER Odontologia.\n{link}";
  it("usa o texto da clínica com o primeiro nome", () => {
    expect(defaultReviewMessage("João Pedro", "ER Odontologia", tpl)).toBe(
      "Olá, João! Obrigado(a) pela confiança no atendimento da Dra. Ewerjane Ribeiro, da ER Odontologia.\n{link}"
    );
  });
  it("sem nome, não deixa vírgula sobrando", () => {
    expect(defaultReviewMessage("  ", "X", tpl).startsWith("Olá! Obrigado")).toBe(true);
  });
  it("texto vazio cai no do sistema", () => {
    expect(defaultReviewMessage("Ana", "Clínica X", "  ")).toContain("atendimento da Clínica X");
  });
});
