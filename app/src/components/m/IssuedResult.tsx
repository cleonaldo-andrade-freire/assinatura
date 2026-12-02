"use client";

import { useState } from "react";
import { RemoteSignPanel } from "@/components/RemoteSignPanel";
import { SharePdfButton } from "./SharePdfButton";
import { pdfDownloadUrl, pdfFileName } from "./pdfLinks";
import s from "./mobileApp.module.css";

/**
 * Logo depois de emitir: o documento já existe (pendente de assinatura) e a
 * ação principal é assinar pelo PC de casa ali mesmo. Se não der (PC
 * desligado), dá pra mandar a via sem assinatura digital e assinar depois.
 */
export function IssuedResult({
  clinicId,
  kind,
  documentId,
  patientName,
  onNew,
}: {
  clinicId: string;
  kind: "atestado" | "receituario";
  documentId: string;
  patientName: string;
  onNew: () => void;
}) {
  const [signed, setSigned] = useState(false);
  const docType = kind === "atestado" ? "certificate" : "prescription";
  const url = pdfDownloadUrl(docType, documentId);
  const fileName = pdfFileName(docType, patientName, documentId);

  return (
    <main className={s.page}>
      <div className={s.successHero}>
        <div className={s.successIcon}>✓</div>
        <strong style={{ fontSize: 18 }}>{kind === "atestado" ? "Atestado emitido" : "Receituário emitido"}</strong>
        <p>{patientName}</p>
      </div>

      <RemoteSignPanel
        clinicId={clinicId}
        documentType={docType}
        documentId={documentId}
        downloadUrl={url}
        fileName={fileName}
        onSigned={() => setSigned(true)}
      />

      <div style={{ display: "grid", gap: 10 }}>
        {!signed && (
          <SharePdfButton downloadUrl={url} fileName={fileName} label="Enviar sem assinatura digital (imprimir)" variant="secondary" />
        )}
        <a href={`/m/docs/${docType}/${documentId}`} className={s.secondary}>
          Ver documento
        </a>
        <button type="button" className={s.secondary} onClick={onNew}>
          Emitir outro documento
        </button>
      </div>
    </main>
  );
}
