"use client";

import { useState } from "react";
import s from "./mobileApp.module.css";

/**
 * Compartilha o PDF pelo menu do iOS (WhatsApp, e-mail, imprimir, salvar).
 * Manda o ARQUIVO, não o link — o link é privado e não abre fora da sessão.
 * Sem suporte a compartilhar arquivo, abre o PDF numa aba.
 */
export function SharePdfButton({
  downloadUrl,
  fileName,
  label,
  variant = "primary",
}: {
  downloadUrl: string;
  fileName: string;
  label: string;
  variant?: "primary" | "secondary";
}) {
  const [busy, setBusy] = useState(false);

  async function share() {
    setBusy(true);
    try {
      const res = await fetch(downloadUrl);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const file = new File([blob], fileName, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: fileName });
        return;
      }
      window.open(downloadUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      window.open(downloadUrl, "_blank", "noopener,noreferrer");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={variant === "primary" ? s.primary : s.secondary} disabled={busy} onClick={share}>
      {busy ? "Preparando…" : label}
    </button>
  );
}

export function pdfFileName(kind: "certificate" | "prescription", patientName: string, id: string): string {
  const slug = patientName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${kind === "certificate" ? "atestado" : "receituario"}-${slug}-${id.slice(0, 8)}.pdf`;
}

export function pdfDownloadUrl(kind: "certificate" | "prescription", id: string): string {
  return kind === "certificate" ? `/api/certificates/download/${id}` : `/api/prescriptions/download/${id}`;
}
