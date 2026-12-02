"use client";

import { useState } from "react";
import s from "./mobileApp.module.css";

/** Reenvia pelo WhatsApp da clínica o link do documento assinado (mesma rota do computador). */
export function ResendWhatsAppButton({ resendUrl }: { resendUrl: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function send() {
    setState("sending");
    try {
      const res = await fetch(resendUrl, { method: "POST" });
      setState(res.ok ? "sent" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <button type="button" className={s.secondary} disabled={state === "sending" || state === "sent"} onClick={send}>
      {state === "sending"
        ? "Enviando…"
        : state === "sent"
          ? "✓ Enviado pelo WhatsApp da clínica"
          : state === "error"
            ? "Falhou — tocar para tentar de novo"
            : "Enviar pelo WhatsApp da clínica"}
    </button>
  );
}
