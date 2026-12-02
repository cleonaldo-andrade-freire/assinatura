/**
 * Preferência "abrir a versão completa no celular" (localStorage) — a opção
 * foi removida (no celular só existe o app). Quem já tinha escolhido ficava
 * preso no painel do computador; por isso a chave é apagada ao abrir.
 */
const LEGACY_PREFER_FULL_KEY = "m:preferFull";

export function clearLegacyPreferFull(): void {
  try {
    localStorage.removeItem(LEGACY_PREFER_FULL_KEY);
  } catch {
    /* navegação privada sem localStorage: nada a limpar */
  }
}
