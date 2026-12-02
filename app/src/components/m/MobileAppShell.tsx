"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import s from "./mobileApp.module.css";

import { PREFER_FULL_KEY } from "./prefs";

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
        <button
          type="button"
          className={s.headerBtn}
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          ⋯
        </button>
        {menuOpen && (
          <div className={s.menu} role="menu">
            <button type="button" role="menuitem" onClick={openFull}>
              🖥️ Abrir versão completa
            </button>
            <button type="button" role="menuitem" onClick={logout}>
              Sair
            </button>
          </div>
        )}
      </header>

      {children}

      {showTabs && (
        <nav className={s.tabBar} aria-label="Navegação">
          {tab("/m", "Início", "⌂", pathname === "/m")}
          <a href="/m/emitir" className={s.tabPlus} aria-label="Emitir documento">
            <span className={s.tabPlusCircle} aria-hidden="true">
              +
            </span>
            Emitir
          </a>
          {tab("/m/docs", "Documentos", "📄", pathname.startsWith("/m/docs"))}
        </nav>
      )}
    </div>
  );
}
