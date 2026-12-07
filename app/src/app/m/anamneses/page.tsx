import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatBRDateTime, formatTimestampBR } from "@/lib/date";
import { ANAMNESIS_STATE_LABEL, anamnesisState, type AnamnesisState } from "@/lib/anamnesisView";
import s from "@/components/m/mobileApp.module.css";

export const dynamic = "force-dynamic";

const LIMIT = 40;

const STATE_BADGE: Record<AnamnesisState, string> = {
  assinada: s.badgeOk,
  respondida: s.badgeWarn,
  aguardando: s.badgeInfo,
};

const segStyle = (active: boolean): React.CSSProperties => ({
  flex: 1,
  minHeight: 44,
  display: "grid",
  placeItems: "center",
  borderRadius: 9,
  fontWeight: 600,
  textDecoration: "none",
  color: active ? "var(--brand-deeper)" : "var(--ink-soft)",
  background: active ? "var(--surface)" : "transparent",
});

/**
 * Anamneses no celular — pra dentista ler o que o paciente acabou de
 * responder antes de começar o atendimento. Padrão: só as respondidas, a mais
 * recente primeiro.
 */
export default async function MobileAnamneses({ searchParams }: { searchParams: { filtro?: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;
  const all = searchParams.filtro === "todas";

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("anamneses")
    .select("id, patient_name, created_at, filled_at")
    .eq("clinic_id", clinic.id)
    .limit(LIMIT);
  query = all
    ? query.order("created_at", { ascending: false })
    : query.not("filled_at", "is", null).order("filled_at", { ascending: false });
  const { data } = await query;
  const rows = (data ?? []) as { id: string; patient_name: string; created_at: string; filled_at: string | null }[];

  const { data: sigs } = rows.length
    ? await supabase
        .from("signatures")
        .select("anamnesis_id")
        .in(
          "anamnesis_id",
          rows.map((r) => r.id)
        )
    : { data: [] as { anamnesis_id: string }[] };
  const signed = new Set((sigs ?? []).map((x) => x.anamnesis_id as string));

  return (
    <main className={s.page}>
      <h1 className={s.pageTitle}>Anamneses</h1>
      <div className={s.segmented} style={{ marginBottom: 14 }}>
        <a href="/m/anamneses" aria-pressed={!all} style={segStyle(!all)}>
          Respondidas
        </a>
        <a href="/m/anamneses?filtro=todas" aria-pressed={all} style={segStyle(all)}>
          Todas
        </a>
      </div>

      {rows.length === 0 ? (
        <p className={s.empty}>{all ? "Nenhuma anamnese enviada ainda." : "Nenhuma anamnese respondida ainda."}</p>
      ) : (
        <div className={s.list}>
          {rows.map((r) => {
            const state = anamnesisState(r.filled_at, signed.has(r.id));
            return (
              <a key={r.id} href={`/m/anamneses/${r.id}`} className={s.row}>
                <span aria-hidden="true">📝</span>
                <span className={s.rowMain}>
                  <span className={s.rowTitle}>{r.patient_name}</span>
                  <span className={s.rowSub}>
                    {r.filled_at ? `Respondida ${formatBRDateTime(r.filled_at)}` : `Enviada ${formatTimestampBR(r.created_at)}`}
                  </span>
                </span>
                <span className={`${s.badge} ${STATE_BADGE[state]}`}>{state === "respondida" ? "Falta assinar" : ANAMNESIS_STATE_LABEL[state]}</span>
              </a>
            );
          })}
        </div>
      )}
    </main>
  );
}
