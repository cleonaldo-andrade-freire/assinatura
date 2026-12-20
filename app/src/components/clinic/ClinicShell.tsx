"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import styles from "@/styles/shell.module.css";
import { MobileAppRedirect } from "@/components/m/MobileAppRedirect";

// Ternário sobre a leitura literal de process.env (não sobre
// isMobileV2Enabled() — precisa ser a expressão literal pro webpack
// DefinePlugin conseguir substituir por um booleano constante em build
// time): com a flag ausente/diferente de "1", isso vira `if (false)` depois
// do define, e o Terser elimina o `dynamic()`, o import() e o componente
// inteiro do grafo de módulos — zero bytes a mais em qualquer rota, exatamente
// o critério de regressão do prompt §2.1.5 ("nenhuma rota desktop pode
// crescer em JS"). Com a flag "1", o import dinâmico normal entra em cena
// (chunk separado, sem SSR, baixado só por quem realmente monta o
// componente — ver isMobileViewport abaixo).
const MobileShellChrome =
  process.env.NEXT_PUBLIC_MOBILE_V2 === "1"
    ? dynamic(() => import("@/components/mobile/MobileShellChrome").then((m) => m.MobileShellChrome), { ssr: false })
    : null;

// Mesmo breakpoint das @media legadas de shell.module.css (368/460 e
// 494/555) — não as edita, só usa o mesmo valor pra decidir, em JS, qual
// chrome montar. Ver docs/mobile-audit.md §0.
const MOBILE_VIEWPORT_QUERY = "(max-width: 767px)";

function DashboardIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      <rect x="13" y="10" width="8" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function AgendaIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="8" cy="14.5" r="1.3" fill="currentColor" />
      <circle cx="12" cy="14.5" r="1.3" fill="currentColor" />
    </svg>
  );
}

function AnamnesesIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M8 3h8a2 2 0 012 2v14a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2zM9 8h6M9 12h6M9 16h3"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CertificateIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 3h9l5 5v13a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M14 3v5h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M9.5 15.5l1.6 1.6L14.5 13.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PrescriptionIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6.5 17.5l6-6a3 3 0 114.24 4.24l-6 6a3 3 0 01-4.24-4.24z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M11 8.5L15.5 13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 20h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function EvolutionsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 19l1-4 10-10 3 3-10 10-4 1z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.5 6.5l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function PatientsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M4.5 20c1-3.6 4-5.6 7.5-5.6s6.5 2 7.5 5.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ProsthesisIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 20l1-6 4-4 4 4 1 6M11 10V5a2 2 0 114 0v5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="13" cy="4" r="1.4" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function LeadsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 5.5h18l-7 8v6l-4 2v-8l-7-8z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ExpensesIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="6" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 10h18" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="16.5" cy="14.5" r="1.4" fill="currentColor" />
    </svg>
  );
}

function CampaignsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 10v4a1 1 0 001 1h3l6 4V5L8 9H5a1 1 0 00-1 1z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M18 9a4 4 0 010 6M8 15l1 4h2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ReviewsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9L12 3.5z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 6h9M17 6h3M4 12h3M9 12h11M4 18h13M21 18h-2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="13" cy="6" r="2.2" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="6" cy="12" r="2.2" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="16" cy="18" r="2.2" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15 17l5-5-5-5M20 12H9M12 19H6a2 2 0 01-2-2V7a2 2 0 012-2h6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" fill="currentColor" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <circle cx="19" cy="12" r="1.8" fill="currentColor" />
    </svg>
  );
}

function CollapseIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed";

// Módulo ligado por clínica (clinics.campaigns_enabled) e só para o owner.
const CAMPAIGNS_HREF = "/dashboard/campanhas";

// Ordem canônica — vale pra sidebar de desktop, que mostra tudo inline sem
// distinção (tem espaço de sobra pros oito destinos).
const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: DashboardIcon },
  { href: "/dashboard/agenda", label: "Agenda", icon: AgendaIcon },
  { href: "/dashboard/anamneses", label: "Anamneses", icon: AnamnesesIcon },
  { href: "/dashboard/atestados", label: "Atestados", icon: CertificateIcon },
  { href: "/dashboard/prescricoes", label: "Receituários", icon: PrescriptionIcon },
  { href: "/dashboard/evolucoes", label: "Evoluções", icon: EvolutionsIcon },
  { href: "/dashboard/pacientes", label: "Pacientes", icon: PatientsIcon },
  { href: "/dashboard/proteses", label: "Próteses", icon: ProsthesisIcon },
  { href: "/dashboard/leads", label: "Leads", icon: LeadsIcon },
  { href: CAMPAIGNS_HREF, label: "Campanhas", icon: CampaignsIcon },
  { href: "/dashboard/avaliacoes", label: "Avaliações", icon: ReviewsIcon },
  { href: "/dashboard/financeiro", label: "Financeiro", icon: ExpensesIcon },
  { href: "/dashboard/configuracoes", label: "Configurações", icon: SettingsIcon },
];

// Itens que a atendente (staff) pode ver no menu.
const STAFF_ALLOWED_HREFS = new Set([
  "/dashboard",
  "/dashboard/agenda",
  "/dashboard/pacientes",
  "/dashboard/proteses",
  "/dashboard/leads",
]);

const ROLE_LABELS: Record<"owner" | "staff", string> = {
  owner: "Proprietário(a)",
  staff: "Atendente",
};

// No celular a barra fixa só tem espaço confortável pra 3 destinos + "Mais"
// — Agenda e Pacientes são as telas mais checadas na correria da recepção,
// Configurações entra fixa por pedido explícito. O resto (Anamneses,
// Atestados, Prescrições, Próteses) vive atrás do "Mais" só no celular; no
// desktop a sidebar mostra todo mundo inline, sem essa distinção.
const MOBILE_PRIMARY_HREFS = new Set(["/dashboard/agenda", "/dashboard/pacientes", "/dashboard/configuracoes"]);

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

interface ClinicShellProps {
  clinicName: string;
  clinicLogoUrl?: string | null;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  /** Papel do usuário logado — controla quais itens aparecem no menu.
   * Default: "owner" (sem restrições) para manter compatibilidade com
   * chamadas existentes que ainda não passam esse prop. */
  role?: "owner" | "staff";
  /** E-mail do usuário logado — mostrado no rodapé da sidebar, junto do papel. */
  userEmail?: string;
  /** Nome de exibição do usuário logado (opcional — cadastrado em "Meu perfil"). */
  userName?: string | null;
  /** Foto de perfil do usuário logado (opcional — cadastrada em "Meu perfil"). */
  userAvatarUrl?: string | null;
  /** clinics.campaigns_enabled — mostra "Campanhas" no menu (só para o owner). */
  campaignsEnabled?: boolean;
}

export function ClinicShell({
  clinicName,
  clinicLogoUrl,
  title,
  subtitle,
  actions,
  children,
  role = "owner",
  userEmail,
  userName,
  userAvatarUrl,
  campaignsEnabled = false,
}: ClinicShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  // Shell mobile v2 (prompt de reformulação mobile) — exclusivo do owner,
  // atrás da flag. `mobileV2Active` já é conhecido no servidor (env var +
  // prop `role`), então não causa mismatch de hidratação. `isMobileViewport`
  // só existe no cliente — default false bate com o que o servidor mandou
  // (igual ao padrão já usado abaixo pra `collapsed`), e é corrigido depois
  // do mount via matchMedia (nunca por user-agent — ver docs/mobile-audit.md
  // e prompt §2.1.3.2, "detecção de mobile no servidor" é o vetor de risco
  // que isso evita).
  const mobileV2Active = process.env.NEXT_PUBLIC_MOBILE_V2 === "1" && role === "owner";
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (!mobileV2Active) return;
    const mq = window.matchMedia(MOBILE_VIEWPORT_QUERY);
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [mobileV2Active]);

  const showMobileV2Chrome = mobileV2Active && isMobileViewport;

  // Filtra itens do menu pelo papel do usuário
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.href === CAMPAIGNS_HREF && !campaignsEnabled) return false;
    return role === "staff" ? STAFF_ALLOWED_HREFS.has(item.href) : true;
  });
  const mobilePrimaryItems = visibleNavItems.filter((item) => MOBILE_PRIMARY_HREFS.has(item.href));
  const moreNavItems = visibleNavItems.filter((item) => !MOBILE_PRIMARY_HREFS.has(item.href));
  // Só lê localStorage depois de montar (evita mismatch de hidratação entre
  // servidor e cliente — o servidor não tem como saber a preferência salva).
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      return next;
    });
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  function isActive(href: string) {
    return href === "/dashboard" ? pathname === "/dashboard" : pathname?.startsWith(href);
  }

  function renderNavLink(item: (typeof NAV_ITEMS)[number], extraClassName?: string, onClick?: () => void) {
    const Icon = item.icon;
    return (
      <a
        key={item.href}
        href={item.href}
        title={item.label}
        onClick={onClick}
        className={`${styles.navLink} ${isActive(item.href) ? styles.navLinkActive : ""} ${extraClassName ?? ""}`}
      >
        <Icon />
        <span className={styles.navLabel}>{item.label}</span>
      </a>
    );
  }

  return (
    <div className={styles.shell}>
      {!showMobileV2Chrome && (
      <aside className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ""}`}>
        <div className={styles.brand}>
          <div className={styles.brandMark}>
            {clinicLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={clinicLogoUrl} alt="" className={styles.brandLogo} />
            ) : (
              initials(clinicName)
            )}
          </div>
          <span className={styles.brandName}>{clinicName}</span>
        </div>

        <nav className={styles.nav}>
          {visibleNavItems.map((item) => renderNavLink(item, MOBILE_PRIMARY_HREFS.has(item.href) ? undefined : styles.navExtra))}
          {moreNavItems.length > 0 && (
            <button
              type="button"
              title="Mais"
              aria-expanded={moreOpen}
              className={`${styles.navLink} ${styles.navMoreToggle}`}
              onClick={() => setMoreOpen((v) => !v)}
            >
              <MoreIcon />
              <span className={styles.navLabel}>Mais</span>
            </button>
          )}
        </nav>

        {moreNavItems.length > 0 && moreOpen && (
          <>
            <button
              type="button"
              aria-label="Fechar menu"
              className={styles.navMoreOverlay}
              onClick={() => setMoreOpen(false)}
            />
            <div className={styles.navMorePanel} role="menu">
              {moreNavItems.map((item) => renderNavLink(item, styles.navMorePanelLink, () => setMoreOpen(false)))}
            </div>
          </>
        )}

        <div className={styles.sidebarFooter}>
          {userEmail && (
            <a
              href="/dashboard/perfil"
              className={styles.userInfo}
              title={`${userName || userEmail} · ${ROLE_LABELS[role]} — editar meu perfil`}
            >
              <div className={styles.userAvatar}>
                {userAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={userAvatarUrl} alt="" className={styles.userAvatarImg} />
                ) : (
                  initials(userName || userEmail.split("@")[0].replace(/[._]/g, " "))
                )}
              </div>
              <div className={styles.userDetails}>
                <span className={styles.userEmail}>{userName || userEmail}</span>
                <span className={styles.userRole}>{ROLE_LABELS[role]}</span>
              </div>
            </a>
          )}
          <button
            type="button"
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            className={`${styles.logoutLink} ${styles.sidebarToggle} ${collapsed ? styles.sidebarToggleCollapsed : ""}`}
            onClick={toggleCollapsed}
          >
            <CollapseIcon />
            <span className={styles.navLabel}>Recolher menu</span>
          </button>
          <button type="button" title="Sair" className={styles.logoutLink} onClick={handleLogout}>
            <LogoutIcon />
            <span className={styles.navLabel}>Sair</span>
          </button>
        </div>
      </aside>
      )}

      <div className={styles.main}>
        <MobileAppRedirect />
        {showMobileV2Chrome && MobileShellChrome ? (
          <MobileShellChrome title={title} actions={actions}>
            {children}
          </MobileShellChrome>
        ) : (
          <>
            <div className={styles.pageHeader}>
              <div>
                <h1 className={styles.pageTitle}>{title}</h1>
                {subtitle && <p className={styles.pageSubtitle}>{subtitle}</p>}
              </div>
              {actions}
            </div>
            <div className={styles.content}>{children}</div>
          </>
        )}
      </div>
    </div>
  );
}
