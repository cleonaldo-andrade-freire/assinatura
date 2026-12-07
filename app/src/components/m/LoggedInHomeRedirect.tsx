"use client";

import { useEffect } from "react";
import { clearLegacyPreferFull } from "./prefs";

/**
 * Endereço do site aberto por quem JÁ está logado (a sessão fica gravada no
 * navegador): entra direto no sistema, sem passar pela landing.
 * - no celular → app (agenda do dia);
 * - no computador → painel.
 * Quem não está logado (pacientes, visitantes) continua vendo a landing.
 */
export function LoggedInHomeRedirect() {
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    if (mobile) {
      clearLegacyPreferFull();
      window.location.replace("/m/agenda");
    } else {
      window.location.replace("/dashboard");
    }
  }, []);
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "#1d473d", fontFamily: "system-ui, sans-serif" }}>
      Abrindo o DentalAgil…
    </div>
  );
}
