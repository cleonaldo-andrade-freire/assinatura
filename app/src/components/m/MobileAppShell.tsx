"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import s from "./mobileApp.module.css";
import { BottomSheet } from "./BottomSheet";

/**
 * Casca do app do celular: cabeçalho com a clínica, conteúdo e barra de abas
 * (Agenda · Início · [+ Novo] · Docs · Mais). No celular só existe o app — o
 * restante do sistema é usado no computador.
 */
export function MobileAppShell({
  clinicName,
  clinicLogoUrl,
  showTabs = true,
  children,
}: {
  clinicName: string;
  clinicLogoUrl: string | null;
  showTabs?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "/m";
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const initials = clinicName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  const tab = (href: string, label: string, icon: string, active: boolean) => (
    <a href={href} className={`${s.tab} ${active ? s.tabActive : ""}`} aria-current={active ? "page" : undefined}>
      <span className={s.tabIcon} aria-hidden="true">
        {icon}
      </span>
      {label}
    </a>
  );

  return (
    <div className={s.app}>
      <header className={s.header}>
        {clinicLogoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={clinicLogoUrl} alt="" className={s.headerLogo} />
        ) : (
          <span className={s.headerLogo}>{initials}</span>
        )}
        <span className={s.headerTitle}>{clinicName}</span>
        {!showTabs && (
          <button type="button" className={s.headerBtn} aria-label="Menu" onClick={() => setMenuOpen(true)}>
            ⋯
          </button>
        )}
      </header>

      {children}

      {showTabs && (
        <nav className={s.tabBar} aria-label="Navegação">
          {tab("/m/agenda", "Agenda", "🗓️", pathname.startsWith("/m/agenda"))}
          {tab("/m", "Início", "⌂", pathname === "/m")}
          <a href="/m/emitir" className={s.tabPlus} aria-label="Novo: agendamento ou documento">
            <span className={s.tabPlusCircle} aria-hidden="true">
              +
            </span>
            Novo
          </a>
          {tab("/m/docs", "Docs", "📄", pathname.startsWith("/m/docs"))}
          <button type="button" className={s.tab} onClick={() => setMenuOpen(true)} style={{ border: 0, background: "transparent", font: "inherit" }}>
            <span className={s.tabIcon} aria-hidden="true">
              ⋯
            </span>
            Mais
          </button>
        </nav>
      )}

      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)}>
        <div className={s.list}>
          <a href="/m/anamneses" className={s.row}>
            📝 <span className={s.rowMain}>Anamneses</span>
            <span aria-hidden="true">›</span>
          </a>
          <button type="button" className={s.row} onClick={logout}>
            ↩︎ <span className={s.rowMain}>Sair</span>
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
