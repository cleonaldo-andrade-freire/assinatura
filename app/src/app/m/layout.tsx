import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { Viewport } from "next";
import { getClinicAndRole } from "@/lib/auth";
import { MobileAppShell } from "@/components/m/MobileAppShell";
import { FullVersionButton } from "@/components/m/FullVersionButton";
import s from "@/components/m/mobileApp.module.css";

export const metadata = { title: "DentalAgil" };

// maximumScale 1: o iPhone para de dar zoom automático ao tocar num campo
// (e de deixar a tela "grande" depois). O zoom de pinça continua funcionando —
// o iOS ignora essa trava pra gestos do usuário, por acessibilidade.
export const viewport: Viewport = {
  themeColor: "#1d473d",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

/**
 * App enxuto do celular: só resumo financeiro do mês e emissão de anamnese,
 * atestado e receituário (com assinatura pelo PC de casa). Exclusivo da
 * dona da clínica — a equipe usa o sistema pelo computador.
 */
export default async function MobileLayout({ children }: { children: ReactNode }) {
  const auth = await getClinicAndRole();
  if (!auth) redirect("/login");
  const { clinic, role } = auth;

  if (role !== "owner") {
    return (
      <MobileAppShell clinicName={clinic.name} clinicLogoUrl={clinic.logo_url} showTabs={false}>
        <main className={s.page}>
          <div className={s.card} style={{ textAlign: "center", marginTop: 24 }}>
            <p style={{ fontSize: 36, margin: 0 }}>🖥️</p>
            <p style={{ fontWeight: 700, fontSize: 17, margin: "8px 0 4px" }}>Use o computador</p>
            <p className={s.cardHint} style={{ fontSize: 14 }}>
              O app do celular é só da dentista responsável. A agenda e os pacientes estão na versão completa.
            </p>
            <div style={{ marginTop: 16 }}>
              <FullVersionButton />
            </div>
          </div>
        </main>
      </MobileAppShell>
    );
  }

  return (
    <MobileAppShell clinicName={clinic.name} clinicLogoUrl={clinic.logo_url}>
      {children}
    </MobileAppShell>
  );
}
