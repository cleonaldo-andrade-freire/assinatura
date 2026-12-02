"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import s from "./mobileApp.module.css";

import { PREFER_FULL_KEY } from "./prefs";
import { BottomSheet } from "./BottomSheet";

/**
 * Casca do app enxuto do celular: cabeçalho com a clínica + menu, conteúdo e
 * barra de abas (Início · [+ Emitir] · Documentos). O resto do sistema fica
 * na "versão completa" (menu ⋯), pensada pro computador.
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

  function openFull() {
    localStorage.setItem(PREFER_FULL_KEY, "1");
    window.location.href = "/dashboard";
  }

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
          <button type="button" className={s.row} onClick={openFull}>
            🖥️ <span className={s.rowMain}>Abrir versão completa</span>
          </button>
          <button type="button" className={s.row} onClick={logout}>
            ↩︎ <span className={s.rowMain}>Sair</span>
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
