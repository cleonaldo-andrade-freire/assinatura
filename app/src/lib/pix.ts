/**
 * BR Code "Pix copia e cola" ESTÁTICO com valor — mesmo gerador do
 * Profissional Solo. Não confirma o pagamento sozinho: a clínica confere no
 * banco e dá baixa no sistema.
 */
export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return (crc & 0xffff).toString(16).toUpperCase().padStart(4, "0");
}

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;
const clean = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w\s]/g, "").toUpperCase().trim();

export type PixKeyType = "cpf_cnpj" | "celular" | "email" | "aleatoria";

/**
 * Normaliza a chave pelo tipo escolhido na configuração — o banco recusa
 * celular sem +55 e CPF/CNPJ com pontuação. Devolve null se não for válida.
 */
export function normalizePixKey(type: PixKeyType, raw: string): string | null {
  const k = raw.trim();
  const digits = k.replace(/\D/g, "");
  switch (type) {
    case "cpf_cnpj":
      return digits.length === 11 || digits.length === 14 ? digits : null;
    case "celular": {
      const local = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
      return local.length === 10 || local.length === 11 ? `+55${local}` : null;
    }
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k) ? k.toLowerCase() : null;
    case "aleatoria":
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k) ? k.toLowerCase() : null;
  }
}

/** Adivinha o tipo de uma chave já salva (pra tela de configuração). */
export function guessPixKeyType(key: string): PixKeyType {
  if (key.includes("@")) return "email";
  if (key.startsWith("+")) return "celular";
  if (/^\d{11}$|^\d{14}$/.test(key)) return "cpf_cnpj";
  return "aleatoria";
}

export function pixPayload(p: { key: string; name: string; city: string; amount: number; txid?: string }): string {
  const txid = (p.txid ?? "***").replace(/[^A-Za-z0-9*]/g, "").slice(0, 25) || "***";
  const body = [
    "000201",
    field("26", field("00", "BR.GOV.BCB.PIX") + field("01", p.key.trim())),
    "52040000",
    "5303986",
    field("54", p.amount.toFixed(2)),
    "5802BR",
    field("59", clean(p.name).slice(0, 25) || "RECEBEDOR"),
    field("60", clean(p.city).slice(0, 15) || "SAO PAULO"),
    field("62", field("05", txid)),
    "6304",
  ].join("");
  return body + crc16(body);
}
