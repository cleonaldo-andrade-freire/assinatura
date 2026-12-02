"use client";

import { useEffect } from "react";
import { clearLegacyPreferFull } from "./prefs";

const MOBILE_QUERY = "(max-width: 767px)";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** Pra onde o celular vai a partir de uma página do painel do computador. */
export function mobileTargetFor(pathname: string): string | null {
  // Avisos do WhatsApp apontam pra anamnese assinada — abre a página dela mesmo.
  if (pathname.startsWith("/dashboard/anamneses/")) return null;
  const doc = pathname.match(new RegExp(`^/dashboard/(atestados|prescricoes)/(${UUID})`, "i"));
  if (doc) return `/m/docs/${doc[1] === "atestados" ? "certificate" : "prescription"}/${doc[2]}`;
  return "/m/agenda";
}

/**
 * No celular só existe o app (/m): qualquer página do painel do computador
 * (/dashboard) leva pra ele. Decide por largura de tela (nunca user-agent).
 */
export function MobileAppRedirect() {
  useEffect(() => {
    if (!window.matchMedia(MOBILE_QUERY).matches) return;
    clearLegacyPreferFull();
    const target = mobileTargetFor(window.location.pathname);
    if (target) window.location.replace(target);
  }, []);
  return null;
}
