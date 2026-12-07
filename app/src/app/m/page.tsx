import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMonthFinance, resolveMonth } from "@/lib/mobileFinance";
import { brDateOnly, brDayRangeUtc } from "@/lib/date";
import { brTime } from "@/lib/mobileAgenda";
import { PatientAvatar } from "@/components/PatientAvatar";
import { FinanceCards } from "@/components/m/FinanceCards";
import s from "@/components/m/mobileApp.module.css";

export const dynamic = "force-dynamic";

const PENDING = ["pendente_assinatura", "falha"];

/** Início do app do celular: resumo financeiro do mês + atalhos de emissão. */
export default async function MobileHome({ searchParams }: { searchParams: { mes?: string } }) {
  const auth = await getClinicAndRole();
  if (!auth || auth.role !== "owner") redirect("/login");
  const { clinic } = auth;

  const supabase = await createSupabaseServerClient();
  const month = resolveMonth(searchParams.mes);
  const [{ current, previous }, certs, rxs] = await Promise.all([
    getMonthFinance(supabase, clinic.id, month, !!clinic.room_rental_enabled),
    supabase.from("certificates").select("id", { count: "exact", head: true }).eq("clinic_id", clinic.id).in("status", PENDING),
    supabase.from("prescriptions").select("id", { count: "exact", head: true }).eq("clinic_id", clinic.id).in("status", PENDING),
  ]);
  const pendingCount = (certs.count ?? 0) + (rxs.count ?? 0);
  const { count: evolutionsToSign } = await supabase
    .from("treatment_evolutions")
    .select("id", { count: "exact", head: true })
    .eq("clinic_id", clinic.id)
    .eq("signature_status", "assinada")
    .eq("dentist_signature_status", "nao_assinada");

  // Próximo paciente de hoje (ou o que está em atendimento agora).
  const { toIso } = brDayRangeUtc(brDateOnly());
  const { data: nextData } = await supabase
    .from("appointments")
    .select("id, patient_id, patient_name, scheduled_at, status")
    .eq("clinic_id", clinic.id)
    .in("status", ["agendado", "confirmado", "em_atendimento"])
    .gte("scheduled_at", new Date(Date.now() - 60 * 60_000).toISOString())
    .lt("scheduled_at", toIso)
    .order("scheduled_at", { ascending: true })
    .limit(1);
  // Anamneses respondidas hoje — a dentista abre e lê antes de atender.
  const { fromIso: todayFromIso } = brDayRangeUtc(brDateOnly());
  const { data: filledToday } = await supabase
    .from("anamneses")
    .select("id, patient_name, filled_at")
    .eq("clinic_id", clinic.id)
    .gte("filled_at", todayFromIso)
    .order("filled_at", { ascending: false })
    .limit(20);
  const answeredToday = (filledToday ?? []) as { id: string; patient_name: string; filled_at: string }[];

  const next = nextData?.[0] as
    | { id: string; patient_id: string | null; patient_name: string; scheduled_at: string; status: string }
    | undefined;

  return (
    <main className={s.page}>
      {next && (
        <a href="/m/agenda" className={s.alertCard} style={{ background: "var(--brand-tint)", borderColor: "var(--brand-bright)" }}>
          <PatientAvatar clinicId={clinic.id} patientId={next.patient_id} name={next.patient_name} size={44} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className={s.cardHint} style={{ margin: 0, display: "block" }}>
              {next.status === "em_atendimento" ? "Em atendimento agora" : "Próximo paciente"}
            </span>
            <strong style={{ display: "block" }}>
              {brTime(next.scheduled_at)} · {next.patient_name}
            </strong>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}

      {answeredToday.length > 0 && (
        <a
          href={answeredToday.length === 1 ? `/m/anamneses/${answeredToday[0].id}` : "/m/anamneses"}
          className={s.alertCard}
          style={{ background: "var(--brand-tint)", borderColor: "var(--brand-bright)" }}
        >
          <span style={{ fontSize: 26 }}>📝</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ display: "block" }}>
              {answeredToday.length === 1
                ? `${answeredToday[0].patient_name} respondeu a anamnese`
                : `${answeredToday.length} anamneses respondidas hoje`}
            </strong>
            <span className={s.cardHint} style={{ margin: 0 }}>
              {answeredToday.length === 1
                ? `às ${brTime(answeredToday[0].filled_at)} · toque para ler`
                : `última: ${answeredToday[0].patient_name}, às ${brTime(answeredToday[0].filled_at)}`}
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}

      <FinanceCards finance={current} previous={previous} isCurrentMonth={month === brDateOnly().slice(0, 7)} />

      {(evolutionsToSign ?? 0) > 0 && (
        <a href="/m/docs" className={s.alertCard}>
          <span style={{ fontSize: 26 }}>🦷</span>
          <span style={{ flex: 1 }}>
            <strong style={{ display: "block" }}>
              {evolutionsToSign} evolu{evolutionsToSign === 1 ? "ção" : "ções"} para você assinar
            </strong>
            <span className={s.cardHint} style={{ margin: 0 }}>
              Toque para assinar todas pelo PC de casa
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}

      {pendingCount > 0 && (
        <a href="/m/docs?filtro=pendentes" className={s.alertCard}>
          <span style={{ fontSize: 26 }}>✍️</span>
          <span style={{ flex: 1 }}>
            <strong style={{ display: "block" }}>
              {pendingCount} documento{pendingCount === 1 ? "" : "s"} sem assinatura digital
            </strong>
            <span className={s.cardHint} style={{ margin: 0 }}>
              Toque para assinar pelo PC de casa
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}

      <p className={s.sectionLabel} style={{ marginTop: 18 }}>
        Novo
      </p>
      <div className={s.bigActions}>
        <EmitLink tipo="agendamento" icon="📅" title="Agendamento" sub="Marcar consulta" />
        <EmitLink tipo="atestado" icon="📋" title="Atestado" sub="Comparecimento ou afastamento" />
        <EmitLink tipo="receituario" icon="💊" title="Receituário" sub="Medicamentos e exames" />
        <EmitLink tipo="anamnese" icon="📝" title="Anamnese" sub="Envia o link pelo WhatsApp" />
      </div>
    </main>
  );
}

function EmitLink({ tipo, icon, title, sub }: { tipo: string; icon: string; title: string; sub: string }) {
  return (
    <a href={`/m/emitir?tipo=${tipo}`} className={s.bigAction}>
      <span className={s.bigActionIcon} aria-hidden="true">
        {icon}
      </span>
      <span>
        <span className={s.bigActionTitle}>{title}</span>
        <span className={s.bigActionSub}>{sub}</span>
      </span>
    </a>
  );
}
