import { notFound, redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DOCUMENT_STATUS_LABEL, type DocumentStatus } from "@/lib/documentStatus";
import { certificateSummary } from "@/lib/certificateKind";
import { formatBRDateTime, formatTimestampBR } from "@/lib/date";
import { RemoteSignPanel } from "@/components/RemoteSignPanel";
import { SharePdfButton } from "@/components/m/SharePdfButton";
import { pdfDownloadUrl, pdfFileName } from "@/components/m/pdfLinks";
import { ResendWhatsAppButton } from "@/components/m/ResendWhatsAppButton";
import { DOC_BADGE } from "@/components/m/docBadge";
import type { Certificate, Prescription } from "@/lib/database.types";
import s from "@/components/m/mobileApp.module.css";

export const dynamic = "force-dynamic";

/** Um atestado ou receituário no celular: assinar pelo PC de casa, compartilhar, reenviar. */
export default async function MobileDocDetail({ params }: { params: { type: string; id: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;
  if (params.type !== "certificate" && params.type !== "prescription") notFound();
  const type = params.type;

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from(type === "certificate" ? "certificates" : "prescriptions")
    .select("*")
    .eq("id", params.id)
    .eq("clinic_id", clinic.id)
    .maybeSingle();
  if (!data) notFound();

  const doc = data as Certificate | Prescription;
  const status = doc.status as DocumentStatus;
  const url = pdfDownloadUrl(type, doc.id);
  const fileName = pdfFileName(type, doc.patient_name, doc.id);
  const needsSignature = status === "pendente_assinatura" || status === "falha";
  const revoked = !!doc.revoked_at;

  const lines: string[] =
    type === "certificate"
      ? [certificateSummary(doc as Certificate)]
      : (doc as Prescription).items.map((i) => `${i.drug_name}${i.dosage ? ` — ${i.dosage}` : ""}`);

  return (
    <main className={s.page}>
      <a href="/m/docs" className={s.linkBtn} style={{ display: "inline-block", textDecoration: "none" }}>
        ‹ Documentos
      </a>
      <h1 className={s.pageTitle} style={{ marginBottom: 6 }}>
        {type === "certificate" ? "Atestado" : "Receituário"}
      </h1>

      <div className={s.card}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <strong style={{ flex: 1, fontSize: 17 }}>{doc.patient_name}</strong>
          <span className={`${s.badge} ${revoked ? s.badgeDanger : DOC_BADGE[status] ?? s.badgeInfo}`}>
            {revoked ? "Revogado" : DOCUMENT_STATUS_LABEL[status] ?? status}
          </span>
        </div>
        <p className={s.cardHint}>Emitido em {formatTimestampBR(doc.created_at)}</p>
        <ul style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: 14.5, lineHeight: 1.5 }}>
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
        {doc.signed_at && <p className={s.cardHint}>Assinado em {formatBRDateTime(doc.signed_at)}</p>}
      </div>

      {needsSignature && !revoked && (
        <RemoteSignPanel clinicId={clinic.id} documentType={type} documentId={doc.id} downloadUrl={url} fileName={fileName} />
      )}

      <div style={{ display: "grid", gap: 10 }}>
        {status === "assinado" && <SharePdfButton downloadUrl={url} fileName={fileName} label="Compartilhar PDF assinado" />}
        {status === "pendente_assinatura" && (
          <SharePdfButton downloadUrl={url} fileName={fileName} label="Enviar sem assinatura digital (imprimir)" variant="secondary" />
        )}
        {status === "assinado" && !revoked && doc.patient_phone && (
          <ResendWhatsAppButton resendUrl={`/api/clinics/${clinic.id}/${type === "certificate" ? "certificates" : "prescriptions"}/${doc.id}/resend`} />
        )}
      </div>
    </main>
  );
}
