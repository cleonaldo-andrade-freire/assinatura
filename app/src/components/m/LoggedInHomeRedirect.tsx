"use client";

import { useEffect } from "react";
import { PREFER_FULL_KEY } from "./prefs";

/**
 * Página inicial (landing) aberta por quem JÁ está logado:
 * - no celular → direto pro app (/m), a não ser que tenha escolhido a versão completa;
 * - no ícone da tela de início (modo app) no computador → direto pro painel.
 * Quem não está logado (ou abre a landing no navegador do computador) continua
 * vendo a página normal — pacientes que instalaram o atalho a partir de um
 * link de assinatura não caem num login sem saída.
 */
export function LoggedInHomeRedirect() {
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (mobile) {
      window.location.replace(localStorage.getItem(PREFER_FULL_KEY) === "1" ? "/dashboard" : "/m/agenda");
    } else if (standalone) {
      window.location.replace("/dashboard");
    }
  }, []);
  return null;
}
