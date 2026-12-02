"use client";

import { useEffect, useState } from "react";
import { PREFER_FULL_KEY } from "./prefs";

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
 * No celular, o painel do computador (/dashboard) leva pro app enxuto (/m).
 * Quem escolheu "Abrir versão completa" no menu do app fica no painel, com
 * uma faixa pra voltar. Decide por largura de tela (nunca user-agent).
 */
export function MobileAppRedirect() {
  const [showBackBar, setShowBackBar] = useState(false);

  useEffect(() => {
    if (!window.matchMedia(MOBILE_QUERY).matches) return;
    if (localStorage.getItem(PREFER_FULL_KEY) === "1") {
      setShowBackBar(true);
      return;
    }
    const target = mobileTargetFor(window.location.pathname);
    if (target) window.location.replace(target);
  }, []);

  if (!showBackBar) return null;
  return (
    <a
      href="/m/agenda"
      onClick={() => localStorage.removeItem(PREFER_FULL_KEY)}
      style={{
        display: "block",
        textAlign: "center",
        padding: "10px 14px",
        background: "var(--brand-deep)",
        color: "#fff",
        fontWeight: 700,
        fontSize: 14,
        textDecoration: "none",
      }}
    >
      📱 Voltar para o app do celular
    </a>
  );
}
