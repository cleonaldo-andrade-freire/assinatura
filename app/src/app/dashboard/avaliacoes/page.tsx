import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { ClinicShell } from "@/components/clinic/ClinicShell";
import { ReviewLinkForm } from "@/components/reviews/ReviewLinkForm";
import { GoogleConnectionPanel } from "@/components/reviews/GoogleConnectionPanel";
import { GoogleReviewsList } from "@/components/reviews/GoogleReviewsList";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { googleBusinessConfigured } from "@/lib/googleBusiness";
import { systemReviewTemplate } from "@/lib/googleReviews";
import { formatTimestampBR } from "@/lib/date";
import { formatBRPhoneLocal } from "@/lib/validation";
import type { ClinicGoogleBusiness, ReviewRequest } from "@/lib/database.types";
import styles from "@/styles/shell.module.css";

export const dynamic = "force-dynamic";

const GOOGLE_STATUS: Record<string, { ok: boolean; text: string }> = {
  conectado: { ok: true, text: "Conta Google conectada." },
  cancelado: { ok: false, text: "A conexão com o Google foi cancelada." },
  sem_refresh: { ok: false, text: "O Google não devolveu a autorização completa. Tente conectar de novo." },
  sem_acesso: { ok: false, text: "O Google ainda não liberou o acesso à API do Perfil da Empresa para este sistema." },
  nao_configurado: { ok: false, text: "A conexão com o Google ainda não foi ativada no servidor." },
  erro: { ok: false, text: "Não foi possível conectar com o Google. Tente de novo." },
};

const REQUESTS_LIMIT = 50;

export default async function AvaliacoesPage({ searchParams }: { searchParams: { google?: string } }) {
  const auth = await getClinicAndRole();
  if (!auth) redirect("/login");
  if (auth.role !== "owner") redirect("/dashboard");
  const { clinic, role, userEmail, userName, userAvatarUrl } = auth;

  // Tabela de conexão só é legível pelo service role (guarda o refresh token) —
  // o token nunca sai do servidor, só e-mail e nome do perfil.
  const supabase = createSupabaseAdminClient();
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [connRes, requestsRes, sent30Res, clicked30Res] = await Promise.all([
    supabase.from("clinic_google_business").select("*").eq("clinic_id", clinic.id).maybeSingle(),
    supabase.from("review_requests").select("*").eq("clinic_id", clinic.id).order("sent_at", { ascending: false }).limit(REQUESTS_LIMIT),
    supabase.from("review_requests").select("id", { count: "exact", head: true }).eq("clinic_id", clinic.id).gte("sent_at", since30),
    supabase
      .from("review_requests")
      .select("id", { count: "exact", head: true })
      .eq("clinic_id", clinic.id)
      .gte("sent_at", since30)
      .not("clicked_at", "is", null),
  ]);
  const conn = connRes.data as ClinicGoogleBusiness | null;
  const requests = (requestsRes.data ?? []) as ReviewRequest[];
  const sent30 = sent30Res.count ?? 0;
  const clicked30 = clicked30Res.count ?? 0;
  const status = searchParams.google ? GOOGLE_STATUS[searchParams.google] : undefined;
  const connected = !!conn?.account_name && !!conn.location_name;

  return (
    <ClinicShell
      clinicName={clinic.name}
      clinicLogoUrl={clinic.logo_url}
      campaignsEnabled={clinic.campaigns_enabled}
      title="Avaliações"
      subtitle="Pedidos de avaliação no Google pelo WhatsApp e respostas às avaliações"
      role={role}
      userEmail={userEmail}
      userName={userName}
      userAvatarUrl={userAvatarUrl}
    >
      {status && (
        <div
          style={{
            padding: 12,
            backgroundColor: "var(--surface-sunken)",
            borderLeft: `4px solid ${status.ok ? "var(--brand)" : "var(--danger)"}`,
            borderRadius: 8,
            marginBottom: 20,
            fontSize: 14,
            fontWeight: 600,
            color: status.ok ? "var(--brand)" : "var(--danger)",
          }}
        >
          {status.text}
        </div>
      )}

      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <p className={styles.panelHeaderTitle}>Link e texto do pedido</p>
        </div>
        <div className={styles.panelBody}>
          <ReviewLinkForm
            clinicId={clinic.id}
            currentUrl={clinic.google_review_url ?? null}
            currentMessage={clinic.google_review_message ?? null}
            systemMessage={systemReviewTemplate(clinic.name)}
          />
          <p style={{ fontSize: 13, color: "var(--ink-soft)", margin: "14px 0 0" }}>
            Para pedir: abra um agendamento <strong>atendido</strong> (na agenda do computador ou no app do celular) e toque em{" "}
            <strong>Pedir avaliação no Google</strong>. A mensagem sai pelo WhatsApp da clínica, só para aquele paciente. Pelas regras do
            Google, o pedido vale para qualquer paciente atendido — não filtre só quem gostou e não ofereça brinde ou desconto em troca.
          </p>
        </div>
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <p className={styles.panelHeaderTitle}>Pedidos enviados</p>
        </div>
        <div className={styles.panelBody}>
          <div className={styles.statGrid} style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{sent30}</div>
              <div className={styles.statLabel}>Enviados nos últimos 30 dias</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{clicked30}</div>
              <div className={styles.statLabel}>Abriram o link</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{sent30 ? `${Math.round((clicked30 / sent30) * 100)}%` : "—"}</div>
              <div className={styles.statLabel}>Taxa de abertura</div>
            </div>
          </div>
          {requests.length === 0 ? (
            <p className={styles.emptyState}>Nenhum pedido enviado ainda.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Paciente</th>
                    <th>Telefone</th>
                    <th>Enviado em</th>
                    <th>Abriu o link</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td>{r.patient_name}</td>
                      <td>{formatBRPhoneLocal(r.patient_phone)}</td>
                      <td>{formatTimestampBR(r.sent_at)}</td>
                      <td>
                        {r.clicked_at ? (
                          <span className={`${styles.statusDot} ${styles.statusOk}`}>Sim, {formatTimestampBR(r.clicked_at)}</span>
                        ) : (
                          <span style={{ color: "var(--ink-faint)" }}>Ainda não</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className={styles.hint} style={{ marginTop: 10 }}>
            &quot;Abriu o link&quot; não garante que a avaliação foi escrita — o Google não informa quem avaliou.
          </p>
        </div>
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <p className={styles.panelHeaderTitle}>Conta Google (Perfil da Empresa)</p>
        </div>
        <div className={styles.panelBody}>
          <GoogleConnectionPanel
            clinicId={clinic.id}
            configured={googleBusinessConfigured()}
            connection={conn ? { email: conn.google_email, locationTitle: conn.location_title, hasLocation: connected } : null}
          />
        </div>
      </div>

      {connected && (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <p className={styles.panelHeaderTitle}>Avaliações no Google</p>
          </div>
          <div className={styles.panelBody}>
            <GoogleReviewsList clinicId={clinic.id} />
          </div>
        </div>
      )}
    </ClinicShell>
  );
}
