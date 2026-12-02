import { describe, expect, it } from "vitest";
import { signRequest, verifyRequest } from "./hmac";
import { APPROVAL_TIMEOUT_MS, PICKUP_TIMEOUT_MS, QUEUE_TIMEOUT_MS, expiryReason, isAgentOnline, normalizeOtpCode } from "./state";

describe("código e-Token", () => {
  it("aceita só dígitos, tolerando espaço de quem cola", () => {
    expect(normalizeOtpCode("123456")).toBe("123456");
    expect(normalizeOtpCode(" 123 456 ")).toBe("123456");
    expect(normalizeOtpCode("12a456")).toBeNull();
    expect(normalizeOtpCode("12")).toBeNull();
    expect(normalizeOtpCode("1".repeat(11))).toBeNull();
  });
});

const SECRET = "s".repeat(48);
const NOW = Date.parse("2026-12-02T12:00:00Z");
const TS = String(Math.floor(NOW / 1000));
const NONCE = "0f6c1d2e-3a4b-4c5d-8e9f-001122334455";
const PATH = "/api/remote-signing/agent/poll";
const BODY = JSON.stringify({ agentVersion: "1.3.0" });

function headers(overrides: Partial<{ timestamp: string; nonce: string; signature: string }> = {}) {
  return {
    timestamp: TS,
    nonce: NONCE,
    signature: signRequest(SECRET, TS, NONCE, "POST", PATH, BODY),
    ...overrides,
  };
}

describe("HMAC do agente", () => {
  it("aceita chamada assinada corretamente", () => {
    expect(verifyRequest(SECRET, headers(), "POST", PATH, BODY, NOW)).toEqual({ ok: true, nonce: NONCE });
  });

  it("recusa segredo errado", () => {
    const sig = signRequest("x".repeat(48), TS, NONCE, "POST", PATH, BODY);
    expect(verifyRequest(SECRET, headers({ signature: sig }), "POST", PATH, BODY, NOW)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("recusa corpo adulterado (ex.: troca do jobId ou da assinatura)", () => {
    expect(verifyRequest(SECRET, headers(), "POST", PATH, BODY + " ", NOW).ok).toBe(false);
  });

  it("recusa caminho diferente do assinado", () => {
    expect(verifyRequest(SECRET, headers(), "POST", "/api/remote-signing/agent/jobs/x/complete", BODY, NOW).ok).toBe(false);
  });

  it("recusa requisição antiga (fora da janela de 2 min)", () => {
    expect(verifyRequest(SECRET, headers(), "POST", PATH, BODY, NOW + 5 * 60_000)).toEqual({ ok: false, reason: "stale_timestamp" });
  });

  it("recusa headers ausentes ou malformados", () => {
    expect(verifyRequest(SECRET, { timestamp: null, nonce: NONCE, signature: "aa" }, "POST", PATH, BODY, NOW).ok).toBe(false);
    expect(verifyRequest(SECRET, headers({ nonce: "curto" }), "POST", PATH, BODY, NOW)).toEqual({ ok: false, reason: "bad_nonce" });
    expect(verifyRequest(SECRET, headers({ signature: "zz" }), "POST", PATH, BODY, NOW).ok).toBe(false);
  });
});

describe("prazos dos pedidos", () => {
  const now = new Date(NOW);
  const ago = (ms: number) => new Date(NOW - ms).toISOString();

  it("pedido não buscado pelo PC expira depois do prazo de coleta (PC offline)", () => {
    expect(expiryReason({ status: "pendente", created_at: ago(PICKUP_TIMEOUT_MS - 1000), claimed_at: null }, now)).toBeNull();
    expect(expiryReason({ status: "pendente", created_at: ago(PICKUP_TIMEOUT_MS + 1000), claimed_at: null }, now)).toMatch(/PC de casa/);
  });

  it("com o PC online, pedido na fila do lote espera a vez (até 15 min)", () => {
    const queued = { status: "pendente" as const, created_at: ago(PICKUP_TIMEOUT_MS * 3), claimed_at: null };
    expect(expiryReason(queued, now, true)).toBeNull();
    expect(expiryReason({ ...queued, created_at: ago(QUEUE_TIMEOUT_MS + 1000) }, now, true)).toMatch(/PC de casa/);
  });

  it("aprovação no app Certisign expira contando a partir da coleta", () => {
    const created = ago(APPROVAL_TIMEOUT_MS * 2);
    expect(expiryReason({ status: "aguardando_aprovacao", created_at: created, claimed_at: ago(60_000) }, now)).toBeNull();
    expect(
      expiryReason({ status: "aguardando_aprovacao", created_at: created, claimed_at: ago(APPROVAL_TIMEOUT_MS + 1000) }, now)
    ).toMatch(/e-Token/);
  });

  it("pedido já terminado nunca expira", () => {
    expect(expiryReason({ status: "assinado", created_at: ago(86_400_000), claimed_at: ago(86_400_000) }, now)).toBeNull();
  });

  it("agente online só com contato recente", () => {
    expect(isAgentOnline(ago(10_000), now)).toBe(true);
    expect(isAgentOnline(ago(120_000), now)).toBe(false);
    expect(isAgentOnline(null, now)).toBe(false);
  });
});
