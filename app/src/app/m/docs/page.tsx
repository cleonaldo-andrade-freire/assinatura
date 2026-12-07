import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DOCUMENT_STATUS_LABEL, type DocumentStatus } from "@/lib/documentStatus";
import { certificateSummary } from "@/lib/certificateKind";
import { formatDateOnlyBR, formatTimestampBR } from "@/lib/date";
import { BatchSignPanel, type BatchItem } from "@/components/m/BatchSignPanel";
import type { Certificate, Prescription } from "@/lib/database.types";
import s from "@/components/m/mobileApp.module.css";
import { DOC_BADGE } from "@/components/m/docBadge";
import { ANAMNESIS_STATE_LABEL, anamnesisState, type AnamnesisState } from "@/lib/anamnesisView";

const ANAMNESIS_BADGE: Record<AnamnesisState, string> = {
  assinada: s.badgeOk,
  respondida: s.badgeWarn,
  aguardando: s.badgeInfo,
};

export const dynamic = "force-dynamic";

const PENDING: DocumentStatus[] = ["pendente_assinatura", "falha"];
const LIMIT = 40;

interface Row {
  type: "certificate" | "prescription" | "anamnesis";
  id: string;
  patient: string;
  summary: string;
  badgeLabel: string;
  badgeClass: string;
  /** Data de ordenação: emissão do documento; pra anamnese, quando o paciente respondeu. */
  createdAt: string;
}

/** Documentos emitidos (atestados e receituários), com filtro dos que faltam assinar. */
export default async function MobileDocs({ searchParams }: { searchParams: { filtro?: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;
  const onlyPending = searchParams.filtro === "pendentes";

  const supabase = await createSupabaseServerClient();
  let certQuery = supabase
    .from("certificates")
    .select("id, patient_name, kind, shift, rest_days, status, created_at")
    .eq("clinic_id", clinic.id)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  let rxQuery = supabase
    .from("prescriptions")
    .select("id, patient_name, items, status, created_at")
    .eq("clinic_id", clinic.id)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (onlyPending) {
    certQuery = certQuery.in("status", PENDING);
    rxQuery = rxQuery.in("status", PENDING);
  }
  // Anamneses entram só em "Todos": quem assina é o paciente, não a dentista.
  const anamnesesQuery = onlyPending
    ? Promise.resolve({ data: [] as { id: string; patient_name: string; created_at: string; filled_at: string | null }[] })
    : supabase
        .from("anamneses")
        .select("id, patient_name, created_at, filled_at")
        .eq("clinic_id", clinic.id)
        .order("created_at", { ascending: false })
        .limit(LIMIT);
  const [certs, rxs, anamnesesRes, evolutionsRes] = await Promise.all([
    certQuery,
    rxQuery,
    anamnesesQuery,
    // Evoluções que o paciente já assinou e esperam a assinatura ICP-Brasil da dentista.
    supabase
      .from("treatment_evolutions")
      .select("id, patient_id, evolution_date")
      .eq("clinic_id", clinic.id)
      .eq("signature_status", "assinada")
      .eq("dentist_signature_status", "nao_assinada")
      .order("evolution_date", { ascending: false })
      .limit(30),
  ]);
  const evolutions = (evolutionsRes.data ?? []) as { id: string; patient_id: string; evolution_date: string }[];
  const evoPatientIds = [...new Set(evolutions.map((e) => e.patient_id))];
  const { data: evoPatients } = evoPatientIds.length
    ? await supabase.from("patients").select("id, name").in("id", evoPatientIds)
    : { data: [] as { id: string; name: string }[] };
  const nameById = new Map((evoPatients ?? []).map((p) => [p.id, p.name as string]));
  const batchItems: BatchItem[] = evolutions.map((e) => ({
    id: e.id,
    title: nameById.get(e.patient_id) ?? "Paciente",
    subtitle: `Evolução de ${formatDateOnlyBR(e.evolution_date)}`,
  }));

  const anamneses = (anamnesesRes.data ?? []) as { id: string; patient_name: string; created_at: string; filled_at: string | null }[];
  const { data: anamnesisSigs } = anamneses.length
    ? await supabase
        .from("signatures")
        .select("anamnesis_id")
        .in(
          "anamnesis_id",
          anamneses.map((a) => a.id)
        )
    : { data: [] as { anamnesis_id: string }[] };
  const signedAnamneses = new Set((anamnesisSigs ?? []).map((x) => x.anamnesis_id as string));

  const rows: Row[] = [
    ...((certs.data ?? []) as Certificate[]).map((c) => ({
      type: "certificate" as const,
      id: c.id,
      patient: c.patient_name,
      summary: `Atestado · ${certificateSummary(c)}`,
      badgeLabel: DOCUMENT_STATUS_LABEL[c.status as DocumentStatus] ?? c.status,
      badgeClass: DOC_BADGE[c.status as DocumentStatus] ?? s.badgeInfo,
      createdAt: c.created_at,
    })),
    ...((rxs.data ?? []) as Prescription[]).map((p) => ({
      type: "prescription" as const,
      id: p.id,
      patient: p.patient_name,
      summary: `Receituário · ${p.items.length} ${p.items.length === 1 ? "item" : "itens"}`,
      badgeLabel: DOCUMENT_STATUS_LABEL[p.status as DocumentStatus] ?? p.status,
      badgeClass: DOC_BADGE[p.status as DocumentStatus] ?? s.badgeInfo,
      createdAt: p.created_at,
    })),
    ...anamneses.map((a) => {
      const state = anamnesisState(a.filled_at, signedAnamneses.has(a.id));
      return {
        type: "anamnesis" as const,
        id: a.id,
        patient: a.patient_name,
        summary: a.filled_at ? "Anamnese · respondida" : "Anamnese · enviada",
        badgeLabel: state === "respondida" ? "Falta assinar" : ANAMNESIS_STATE_LABEL[state],
        badgeClass: ANAMNESIS_BADGE[state],
        createdAt: a.filled_at ?? a.created_at,
      };
    }),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, LIMIT);

  return (
    <main className={s.page}>
      <h1 className={s.pageTitle}>Documentos</h1>
      {batchItems.length > 0 && <BatchSignPanel clinicId={clinic.id} items={batchItems} />}
      <div className={s.segmented} style={{ marginBottom: 14 }}>
        <a
          href="/m/docs"
          aria-pressed={!onlyPending}
          style={{ flex: 1, minHeight: 44, display: "grid", placeItems: "center", borderRadius: 9, fontWeight: 600, textDecoration: "none", color: !onlyPending ? "var(--brand-deeper)" : "var(--ink-soft)", background: !onlyPending ? "var(--surface)" : "transparent" }}
        >
          Todos
        </a>
        <a
          href="/m/docs?filtro=pendentes"
          aria-pressed={onlyPending}
          style={{ flex: 1, minHeight: 44, display: "grid", placeItems: "center", borderRadius: 9, fontWeight: 600, textDecoration: "none", color: onlyPending ? "var(--brand-deeper)" : "var(--ink-soft)", background: onlyPending ? "var(--surface)" : "transparent" }}
        >
          Falta assinar
        </a>
      </div>

      {rows.length === 0 ? (
        <p className={s.empty}>{onlyPending ? "Nenhum documento esperando assinatura. 🎉" : "Nenhum documento emitido ainda."}</p>
      ) : (
        <div className={s.list}>
          {rows.map((r) => (
            <a
              key={`${r.type}-${r.id}`}
              href={r.type === "anamnesis" ? `/m/anamneses/${r.id}?voltar=%2Fm%2Fdocs` : `/m/docs/${r.type}/${r.id}`}
              className={s.row}
            >
              <span aria-hidden="true">{r.type === "certificate" ? "📋" : r.type === "prescription" ? "💊" : "📝"}</span>
              <span className={s.rowMain}>
                <span className={s.rowTitle}>{r.patient}</span>
                <span className={s.rowSub}>
                  {r.summary} · {formatTimestampBR(r.createdAt)}
                </span>
              </span>
              <span className={`${s.badge} ${r.badgeClass}`}>{r.badgeLabel}</span>
            </a>
          ))}
        </div>
      )}
    </main>
  );
}
