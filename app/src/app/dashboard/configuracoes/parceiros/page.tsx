import { redirect } from "next/navigation";
import Link from "next/link";
import { getClinicAndRole } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClinicShell } from "@/components/clinic/ClinicShell";
import { PartnersManager } from "@/components/PartnersManager";
import type { Partner } from "@/lib/database.types";
import styles from "@/styles/shell.module.css";

export default async function PartnersPage() {
  const auth = await getClinicAndRole();
  if (!auth) redirect("/login");
  if (auth.role !== "owner") redirect("/dashboard");
  const { clinic, role, userEmail, userName, userAvatarUrl } = auth;

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("partners")
    .select("*")
    .eq("clinic_id", clinic.id)
    .order("active", { ascending: false })
    .order("name", { ascending: true });

  return (
    <ClinicShell
      clinicName={clinic.name}
      clinicLogoUrl={clinic.logo_url}
      campaignsEnabled={clinic.campaigns_enabled}
      title="Parceiros"
      subtitle="Dentistas de outras especialidades — separa a parte da clínica na receita"
      role={role}
      userEmail={userEmail}
      userName={userName}
      userAvatarUrl={userAvatarUrl}
      actions={
        <Link href="/dashboard/configuracoes" className={`${styles.btn} ${styles.btnGhost}`}>
          ← Configurações
        </Link>
      }
    >
      <PartnersManager clinicId={clinic.id} initialPartners={(data as Partner[]) ?? []} />
    </ClinicShell>
  );
}
