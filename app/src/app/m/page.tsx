import { redirect } from "next/navigation";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMonthFinance, resolveMonth } from "@/lib/mobileFinance";
import { brDateOnly } from "@/lib/date";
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

  return (
    <main className={s.page}>
      <FinanceCards finance={current} previous={previous} isCurrentMonth={month === brDateOnly().slice(0, 7)} />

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
        Emitir
      </p>
      <div className={s.bigActions}>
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
