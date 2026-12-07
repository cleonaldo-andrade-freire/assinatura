"use client";

import { useState } from "react";
import { RemoteSignPanel } from "@/components/RemoteSignPanel";
import { SharePdfButton } from "./SharePdfButton";
import { pdfDownloadUrl, pdfFileName } from "./pdfLinks";
import s from "./mobileApp.module.css";

/** Um documento emitido. `label` só existe quando saiu mais de um (antibiótico separado). */
export interface IssuedDoc {
  id: string;
  label: string | null;
}

/**
 * Logo depois de emitir: o documento já existe (pendente de assinatura) e a
 * ação principal é assinar pelo PC de casa ali mesmo. Se não der (PC
 * desligado), dá pra mandar a via sem assinatura digital e assinar depois.
 * Com o antibiótico em documento separado, cada receituário tem o seu bloco.
 */
export function IssuedResult({
  clinicId,
  kind,
  docs,
  patientName,
  onNew,
}: {
  clinicId: string;
  kind: "atestado" | "receituario";
  docs: IssuedDoc[];
  patientName: string;
  onNew: () => void;
}) {
  const docType = kind === "atestado" ? "certificate" : "prescription";
  const many = docs.length > 1;

  return (
    <main className={s.page}>
      <div className={s.successHero}>
        <div className={s.successIcon}>✓</div>
        <strong style={{ fontSize: 18 }}>
          {kind === "atestado" ? "Atestado emitido" : many ? `${docs.length} receituários emitidos` : "Receituário emitido"}
        </strong>
        <p>{patientName}</p>
      </div>

      {docs.map((doc) => (
        <IssuedDocBlock key={doc.id} clinicId={clinicId} docType={docType} doc={doc} patientName={patientName} many={many} />
      ))}

      <div style={{ display: "grid", gap: 10 }}>
        <button type="button" className={s.secondary} onClick={onNew}>
          Emitir outro documento
        </button>
      </div>
    </main>
  );
}

function IssuedDocBlock({
  clinicId,
  docType,
  doc,
  patientName,
  many,
}: {
  clinicId: string;
  docType: "certificate" | "prescription";
  doc: IssuedDoc;
  patientName: string;
  many: boolean;
}) {
  const [signed, setSigned] = useState(false);
  const url = pdfDownloadUrl(docType, doc.id);
  const fileName = pdfFileName(docType, patientName, doc.id);

  return (
    <div style={many ? { border: "1px solid var(--line)", borderRadius: 14, padding: 12, marginBottom: 14 } : undefined}>
      {many && doc.label && <p className={s.sectionLabel}>{doc.label}</p>}
      <RemoteSignPanel
        clinicId={clinicId}
        documentType={docType}
        documentId={doc.id}
        downloadUrl={url}
        fileName={fileName}
        onSigned={() => setSigned(true)}
      />
      <div style={{ display: "grid", gap: 10, marginBottom: many ? 0 : 10 }}>
        {!signed && (
          <SharePdfButton downloadUrl={url} fileName={fileName} label="Enviar sem assinatura digital (imprimir)" variant="secondary" />
        )}
        <a href={`/m/docs/${docType}/${doc.id}`} className={s.secondary}>
          Ver documento
        </a>
      </div>
    </div>
  );
}
