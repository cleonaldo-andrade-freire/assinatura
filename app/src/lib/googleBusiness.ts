import crypto from "crypto";
import { safeEqual } from "@/lib/safeEqual";

/**
 * Cliente mínimo da API do Google Perfil da Empresa (Google Business Profile):
 * conexão OAuth da conta Google dona do perfil, leitura das avaliações e
 * resposta a elas. A API NÃO permite criar avaliação — só o próprio paciente,
 * logado no Google, escreve (ver googleReviews.ts).
 *
 * Exige GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (Google Cloud → OAuth client
 * "Aplicativo da Web") e o acesso à API liberado pelo Google para o projeto
 * (formulário "Business Profile API access"). Sem acesso liberado, as
 * chamadas voltam 403/429 e a tela explica isso.
 */

const SCOPES = ["https://www.googleapis.com/auth/business.manage", "openid", "email"];
const STATE_TTL_MS = 15 * 60 * 1000;

export class GoogleBusinessError extends Error {
  constructor(
    message: string,
    public status: number,
    /** API ainda não liberada pelo Google para o projeto (403/429 com cota zero). */
    public accessNotGranted = false
  ) {
    super(message);
  }
}

export function googleBusinessConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function redirectUri(): string {
  return `${process.env.NEXT_PUBLIC_APP_URL}/api/google-business/callback`;
}

function stateKey(): string {
  return process.env.GOOGLE_CLIENT_SECRET!;
}

/** state assinado (clínica + usuário + horário) — evita que alguém conecte o Google de outra clínica. */
export function signState(clinicId: string, userId: string): string {
  const payload = Buffer.from(JSON.stringify({ c: clinicId, u: userId, t: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", stateKey()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyState(state: string): { clinicId: string; userId: string } | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", stateKey()).update(payload).digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { c: string; u: string; t: number };
    if (Date.now() - data.t > STATE_TTL_MS) return null;
    return { clinicId: data.c, userId: data.u };
  } catch {
    return null;
  }
}

export function buildAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    // offline + consent: garante o refresh_token (sem ele, a conexão cairia em 1h).
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function tokenRequest(body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...body,
    }),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new GoogleBusinessError(`Google OAuth: ${String(data.error_description ?? data.error ?? res.status)}`, res.status);
  }
  return data;
}

export async function exchangeCode(code: string): Promise<{ refreshToken: string | null; accessToken: string; email: string | null }> {
  const data = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  const accessToken = String(data.access_token);
  let email: string | null = null;
  try {
    const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (res.ok) email = ((await res.json()) as { email?: string }).email ?? null;
  } catch {
    // só informativo
  }
  return { refreshToken: (data.refresh_token as string | undefined) ?? null, accessToken, email };
}

export async function getAccessToken(refreshToken: string): Promise<string> {
  const data = await tokenRequest({ refresh_token: refreshToken, grant_type: "refresh_token" });
  return String(data.access_token);
}

export async function revokeToken(token: string): Promise<void> {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => {});
}

async function api<T>(accessToken: string, url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error("Google Business API respondeu", res.status, url, text.slice(0, 500));
    const accessNotGranted =
      res.status === 429 || (res.status === 403 && /SERVICE_DISABLED|has not been used|PERMISSION_DENIED|quota/i.test(text));
    throw new GoogleBusinessError(`Google Business API ${res.status}`, res.status, accessNotGranted);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export type GoogleLocation = { accountName: string; locationName: string; title: string; address: string | null };

/** Todos os perfis (locais) a que a conta conectada tem acesso. */
export async function listLocations(accessToken: string): Promise<GoogleLocation[]> {
  const accounts = await api<{ accounts?: { name: string }[] }>(
    accessToken,
    "https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20"
  );
  const out: GoogleLocation[] = [];
  for (const account of accounts.accounts ?? []) {
    const data = await api<{
      locations?: { name: string; title?: string; storefrontAddress?: { addressLines?: string[]; locality?: string } }[];
    }>(
      accessToken,
      `https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?pageSize=100&readMask=name,title,storefrontAddress`
    );
    for (const loc of data.locations ?? []) {
      const addr = loc.storefrontAddress;
      const address = addr ? [...(addr.addressLines ?? []), addr.locality].filter(Boolean).join(", ") || null : null;
      out.push({ accountName: account.name, locationName: loc.name, title: loc.title ?? loc.name, address });
    }
  }
  return out;
}

export type GoogleReview = {
  /** accounts/x/locations/y/reviews/z — usado para responder. */
  name: string;
  reviewer: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
  starRating: string;
  comment?: string;
  createTime: string;
  updateTime: string;
  reviewReply?: { comment: string; updateTime: string };
};

export type GoogleReviewsPage = {
  reviews: GoogleReview[];
  averageRating: number | null;
  totalReviewCount: number;
  nextPageToken: string | null;
};

/** "locations/456" (Business Information) + "accounts/123" → caminho da API v4 de avaliações. */
function v4LocationPath(accountName: string, locationName: string): string {
  const locId = locationName.replace(/^.*locations\//, "");
  return `${accountName}/locations/${locId}`;
}

export async function listReviews(
  accessToken: string,
  accountName: string,
  locationName: string,
  pageToken?: string | null
): Promise<GoogleReviewsPage> {
  const params = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc" });
  if (pageToken) params.set("pageToken", pageToken);
  const data = await api<{ reviews?: GoogleReview[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string }>(
    accessToken,
    `https://mybusiness.googleapis.com/v4/${v4LocationPath(accountName, locationName)}/reviews?${params}`
  );
  return {
    reviews: data.reviews ?? [],
    averageRating: data.averageRating ?? null,
    totalReviewCount: data.totalReviewCount ?? 0,
    nextPageToken: data.nextPageToken ?? null,
  };
}

/** A avaliação tem que ser do local conectado — impede responder em perfil alheio montando o nome à mão. */
export function reviewBelongsTo(reviewName: string, accountName: string, locationName: string): boolean {
  return new RegExp(`^${v4LocationPath(accountName, locationName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/reviews/[^/]+$`).test(
    reviewName
  );
}

export async function replyToReview(accessToken: string, reviewName: string, comment: string): Promise<void> {
  await api(accessToken, `https://mybusiness.googleapis.com/v4/${reviewName}/reply`, {
    method: "PUT",
    body: JSON.stringify({ comment }),
  });
}

export async function deleteReviewReply(accessToken: string, reviewName: string): Promise<void> {
  await api(accessToken, `https://mybusiness.googleapis.com/v4/${reviewName}/reply`, { method: "DELETE" });
}
