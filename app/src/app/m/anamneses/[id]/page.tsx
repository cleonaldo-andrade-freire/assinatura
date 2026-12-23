import { notFound, redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatBRDateTime, formatTimestampBR } from "@/lib/date";
import { ANAMNESIS_STATE_LABEL, anamnesisState, answerColor } from "@/lib/anamnesisView";
import { SharePdfButton } from "@/components/m/SharePdfButton";
import { MobileAnamnesisAi } from "@/components/m/MobileAnamnesisAi";
import type { Anamnesis } from "@/lib/database.types";
import s from "@/components/m/mobileApp.module.css";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Respostas de uma anamnese no celular, pra ler antes/durante o atendimento. */
export default async function MobileAnamnesisDetail({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { voltar?: string };
}) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;
  if (!UUID.test(params.id)) notFound();

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("anamneses").select("*").eq("id", params.id).eq("clinic_id", clinic.id).maybeSingle();
  if (!data) notFound();
  const anamnesis = data as Anamnesis;

  const { data: sig } = await supabase
    .from("signatures")
    .select("id, signed_at_server, dentist_signature_status")
    .eq("anamnesis_id", anamnesis.id)
    .maybeSingle();
  const signature = sig as { id: string; signed_at_server: string; dentist_signature_status: string } | null;
  const state = anamnesisState(anamnesis.filled_at, !!signature);

  // Volta pra onde veio (atendimento ou Documentos); senão pra lista de anamneses.
  const v = searchParams.voltar ?? "";
  const back = /^\/m\/atendimento\/[0-9a-f-]{36}$/i.test(v) || v === "/m/docs" ? v : null;
  const backLabel = v === "/m/docs" ? "Documentos" : "Voltar ao atendimento";

  const slug = anamnesis.patient_name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return (
    <main className={s.page}>
      <a href={back ?? "/m/anamneses"} className={s.linkBtn} style={{ display: "inline-block", textDecoration: "none" }}>
        ‹ {back ? backLabel : "Anamneses"}
      </a>
      <h1 className={s.pageTitle} style={{ marginBottom: 6 }}>
        Anamnese
      </h1>

      <div className={s.card}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <strong style={{ flex: 1, fontSize: 17 }}>{anamnesis.patient_name}</strong>
          <span className={`${s.badge} ${state === "assinada" ? s.badgeOk : state === "respondida" ? s.badgeWarn : s.badgeInfo}`}>
            {state === "respondida" ? "Falta assinar" : ANAMNESIS_STATE_LABEL[state]}
          </span>
        </div>
        <p className={s.cardHint}>
          {anamnesis.filled_at ? `Respondida em ${formatBRDateTime(anamnesis.filled_at)}` : `Enviada em ${formatTimestampBR(anamnesis.created_at)}`}
          {signature && ` · assinada em ${formatBRDateTime(signature.signed_at_server)}`}
        </p>
      </div>

      {state === "aguardando" ? (
        <p className={s.empty}>O paciente ainda não respondeu esta anamnese.</p>
      ) : (
        <>
          <MobileAnamnesisAi
            clinicId={clinic.id}
            anamnesisId={anamnesis.id}
            analysis={anamnesis.ai_analysis}
            analyzedAt={anamnesis.ai_analysis_at}
            error={anamnesis.ai_analysis_error}
            signedAt={signature?.signed_at_server ?? null}
            filled={!!anamnesis.filled_at}
          />
          {state === "respondida" && (
            <p className={s.cardHint} style={{ margin: "0 0 10px" }}>
              O paciente respondeu, mas ainda não assinou. As respostas servem pro atendimento.
            </p>
          )}
          <div className={s.card} style={{ padding: "4px 16px" }}>
            {anamnesis.answers.map((a, i) => (
              <div
                key={i}
                style={{ padding: "10px 0", borderBottom: i === anamnesis.answers.length - 1 ? "none" : "1px solid var(--line)" }}
              >
                <div style={{ fontSize: 13, color: "var(--ink-soft)", marginBottom: 2 }}>{a.question}</div>
                <div style={{ fontSize: 15.5, fontWeight: 700, color: answerColor(a.answer), whiteSpace: "pre-wrap" }}>
                  {a.answer || "—"}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {signature && (
        <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
          <SharePdfButton
            downloadUrl={`/api/pdf/${signature.id}${signature.dentist_signature_status === "assinada" ? "/dentista" : ""}`}
            fileName={`anamnese-${slug}-${anamnesis.id.slice(0, 8)}.pdf`}
            label="Compartilhar PDF assinado"
            variant="secondary"
          />
        </div>
      )}
    </main>
  );
}
