import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClinicShell } from "@/components/clinic/ClinicShell";
import { LeadsBoard } from "@/components/LeadsBoard";
import { NewLeadButton } from "@/components/NewLeadButton";
import { LeadsExportButton } from "@/components/LeadsExportButton";
import { LEAD_BOARD_STATUSES, backfillLeadNamesFromPatients } from "@/lib/leads";
import type { Lead } from "@/lib/database.types";
import {
  CONVERSION_APPOINTMENT_STATUSES,
  computeLeadConversions,
  type ConversionAppointment,
  type ConversionLead,
  type LeadConversion,
} from "@/lib/leadConversion";
import styles from "@/styles/shell.module.css";

/** Lead 'scheduled' mais antigo que isto sai do quadro sozinho no próximo
 * carregamento da página — faxina lazy, sem cron (ver guia-deploy: cron no
 * Hobby é limitado a 1x/dia). */
const AUTO_ARCHIVE_SCHEDULED_DAYS = 45;

/** Teto de linhas nas listas de agendados/arquivados — o que passa disso é
 * histórico e não precisa aparecer na tela de triagem. */
const LIST_LIMIT = 50;

export default async function LeadsPage({ searchParams }: { searchParams: { conv?: string } }) {
  const auth = await getClinicAndRole();
  if (!auth) redirect("/login");
  const { clinic, role, userEmail, userName, userAvatarUrl } = auth;

  const supabase = await createSupabaseServerClient();

  // Faxina: agendados antigos saem do quadro antes de qualquer leitura.
  const autoArchiveCutoff = new Date(Date.now() - AUTO_ARCHIVE_SCHEDULED_DAYS * 86_400_000).toISOString();
  await supabase
    .from("leads")
    .update({ archived_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("clinic_id", clinic.id)
    .eq("status", "scheduled")
    .is("archived_at", null)
    .lt("created_at", autoArchiveCutoff);

  // Leads "Sem nome ainda" cujo telefone já é de um paciente cadastrado
  // ganham o nome dele antes da leitura abaixo.
  await backfillLeadNamesFromPatients(supabase, clinic.id);

  const [openRes, scheduledRes, archivedRes] = await Promise.all([
    supabase
      .from("leads")
      .select("*")
      .eq("clinic_id", clinic.id)
      .in("status", LEAD_BOARD_STATUSES)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("leads")
      .select("*")
      .eq("clinic_id", clinic.id)
      .eq("status", "scheduled")
      .is("archived_at", null)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(LIST_LIMIT),
    supabase
      .from("leads")
      .select("*")
      .eq("clinic_id", clinic.id)
      .not("archived_at", "is", null)
      .order("archived_at", { ascending: false })
      .limit(LIST_LIMIT),
  ]);

  // Conversão: TODOS os leads (não só os 50 das listas) × TODO o histórico de
  // agendamentos válidos — o histórico anterior aos leads é o que diz quem já
  // era paciente (esse não conta como conversão).
  const allLeads = await fetchAllRows<ConversionLead>((from, to) =>
    supabase
      .from("leads")
      .select("id, patient_phone, created_at")
      .eq("clinic_id", clinic.id)
      .order("created_at", { ascending: true })
      .range(from, to)
  );
  const appointments =
    allLeads.length > 0
      ? await fetchAllRows<ConversionAppointment>((from, to) =>
          supabase
            .from("appointments")
            .select("patient_phone, status, scheduled_at, created_at")
            .eq("clinic_id", clinic.id)
            .in("status", CONVERSION_APPOINTMENT_STATUSES)
            .order("created_at", { ascending: true })
            .range(from, to)
        )
      : [];
  const { conversions: conversionMap, newContacts } = computeLeadConversions(allLeads, appointments);
  const conversions: Record<string, LeadConversion> = Object.fromEntries(conversionMap);
  const conversionStats = {
    total: newContacts,
    atendido: [...conversionMap.values()].filter((c) => c.kind === "atendido").length,
    agendado: [...conversionMap.values()].filter((c) => c.kind !== "atendido").length,
  };

  // Filtro "só conversões" (?conv=AAAA-MM ou ?conv=todas): carrega os leads
  // convertidos completos, inclusive os que não cabem nas listas de 50.
  const convParam = searchParams.conv;
  const conversionFilter =
    convParam === "todas" || (convParam && /^\d{4}-\d{2}$/.test(convParam)) ? convParam : null;
  let conversionLeads: Lead[] = [];
  if (conversionFilter) {
    const ids = Object.entries(conversions)
      .filter(([, c]) => conversionFilter === "todas" || c.month === conversionFilter)
      .map(([id]) => id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase
        .from("leads")
        .select("*")
        .eq("clinic_id", clinic.id)
        .in("id", ids.slice(i, i + 200));
      conversionLeads.push(...((data as Lead[]) ?? []));
    }
    conversionLeads = conversionLeads.sort((a, b) =>
      conversions[b.id].appointmentAt.localeCompare(conversions[a.id].appointmentAt)
    );
  }

  // Sem isso, uma query que falha (ex.: coluna de migration ainda não
  // aplicada) devolvia lista vazia e o quadro parecia só "sem leads".
  const loadError = openRes.error ?? scheduledRes.error ?? archivedRes.error;

  return (
    <ClinicShell
      clinicName={clinic.name}
      clinicLogoUrl={clinic.logo_url}
      campaignsEnabled={clinic.campaigns_enabled}
      title="Leads"
      subtitle="Triagem automática por IA no WhatsApp — números fora do fluxo de anamnese/agenda"
      role={role}
      userEmail={userEmail}
      userName={userName}
      userAvatarUrl={userAvatarUrl}
      actions={
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {role === "owner" && clinic.campaigns_enabled && (
            <a href="/dashboard/campanhas" className={`${styles.btn} ${styles.btnGhost}`}>
              Campanhas
            </a>
          )}
          <LeadsExportButton clinicId={clinic.id} />
          <NewLeadButton clinicId={clinic.id} />
        </div>
      }
    >
      {loadError ? (
        <div
          style={{
            padding: 14,
            background: "var(--surface-sunken)",
            borderLeft: "4px solid var(--danger)",
            borderRadius: 8,
          }}
        >
          <p style={{ margin: 0, fontWeight: 600, color: "var(--danger)" }}>Não deu pra carregar os leads.</p>
          <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--ink-soft)" }}>{loadError.message}</p>
        </div>
      ) : (
        <LeadsBoard
          clinicId={clinic.id}
          role={role}
          openLeads={(openRes.data as Lead[]) ?? []}
          scheduledLeads={(scheduledRes.data as Lead[]) ?? []}
          archivedLeads={(archivedRes.data as Lead[]) ?? []}
          listLimit={LIST_LIMIT}
          conversions={conversions}
          conversionStats={conversionStats}
          conversionFilter={conversionFilter}
          conversionLeads={conversionLeads}
        />
      )}
    </ClinicShell>
  );
}

/** O Supabase devolve no máximo 1000 linhas por consulta — pagina até acabar. */
async function fetchAllRows<T>(
  query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const PAGE = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error || !data) break;
    rows.push(...(data as T[]));
    if (data.length < PAGE) break;
  }
  return rows;
}
