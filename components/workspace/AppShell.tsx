"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BadgeCheck,
  BrainCircuit,
  Building2,
  ChevronRight,
  Clock3,
  ClipboardCheck,
  FileText,
  Home,
  Layers,
  Menu,
  Package,
  ScanSearch,
  X,
  Users,
} from "lucide-react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { UserNav } from "@/components/auth/UserNav";
import { useAuth } from "@/components/providers/AuthProvider";
import styles from "./app-shell.module.css";

type NavigationItem = {
  href: string;
  label: string;
  description: string;
  icon: typeof Home;
};

type NavigationGroup = {
  label: string;
  items: NavigationItem[];
};

const navigationGroups: NavigationGroup[] = [
  {
    label: "Workspace",
    items: [
      {
        href: "/",
        label: "Overview",
        description: "Revenue operations overview",
        icon: Home,
      },
    ],
  },
  {
    label: "CRM",
    items: [
      {
        href: "/leads",
        label: "Leads",
        description: "Lead records and pipeline",
        icon: Activity,
      },
      {
        href: "/customers",
        label: "Customers",
        description: "Customer profiles and 360 view",
        icon: Building2,
      },
    ],
  },
  {
    label: "Workflows",
    items: [
      {
        href: "/qualification",
        label: "Lead qualification",
        description: "Lead intelligence and routing",
        icon: BadgeCheck,
      },
      {
        href: "/data-cleaning",
        label: "Data cleaning",
        description: "Review and approve CRM corrections",
        icon: ScanSearch,
      },
      {
        href: "/next-best-actions",
        label: "Next best actions",
        description: "Evidence-backed recommendations",
        icon: BrainCircuit,
      },
      {
        href: "/sales-meetings",
        label: "Sales meetings",
        description: "Meeting intelligence",
        icon: ClipboardCheck,
      },
      {
        href: "/quotes",
        label: "Quotes & proposals",
        description: "Commercial proposals",
        icon: FileText,
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        href: "/follow-ups",
        label: "Follow-up cadences",
        description: "Sequences and execution history",
        icon: Clock3,
      },
      {
        href: "/segments",
        label: "Customer segments",
        description: "Audience definition and evaluation",
        icon: Layers,
      },
      {
        href: "/renewals",
        label: "Contract renewals",
        description: "Renewal decisions and approvals",
        icon: FileText,
      },
      {
        href: "/review",
        label: "Review queue",
        description: "Human approval queue",
        icon: ClipboardCheck,
      },
      {
        href: "/workflow-runs",
        label: "Workflow runs",
        description: "Execution history and failure details",
        icon: Activity,
      },
      {
        href: "/customer-tasks",
        label: "Customer tasks",
        description: "Customer success task lifecycle",
        icon: ClipboardCheck,
      },
    ],
  },
];

function isRouteActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const visibleNavigationGroups = useMemo<NavigationGroup[]>(
    () =>
      isAdmin
        ? [
            ...navigationGroups,
            {
              label: "Administration",
              items: [
                {
                  href: "/catalog",
                  label: "Product catalog",
                  description: "Manage quote products and pricing",
                  icon: Package,
                },
                {
                  href: "/admin/users",
                  label: "User management",
                  description: "Manage workspace accounts and roles",
                  icon: Users,
                },
              ],
            },
          ]
        : navigationGroups,
    [isAdmin],
  );
  const [mobileOpenPath, setMobileOpenPath] = useState<string | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileOpen = mobileOpenPath === pathname;

  const activeItem = useMemo(
    () =>
      visibleNavigationGroups
        .flatMap((group) => group.items)
        .find((item) => isRouteActive(pathname, item.href)),
    [pathname, visibleNavigationGroups],
  );

  const isAuthRoute =
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/register" ||
    pathname.startsWith("/register/") ||
    pathname.startsWith("/feedback/survey/");

  useEffect(() => {
    if (!mobileOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.querySelector<HTMLAnchorElement>("#app-navigation a")?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      menuButtonRef.current?.focus();
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpenPath(null);
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = document.querySelectorAll<HTMLElement>(
        "#app-navigation a[href], #app-navigation button:not([disabled]), #app-navigation [tabindex]:not([tabindex='-1'])",
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        return;
      }

      const active = document.activeElement;
      if (event.shiftKey && (active === first || !document.querySelector("#app-navigation")?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !document.querySelector("#app-navigation")?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  if (isAuthRoute) return <>{children}</>;

  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#app-content">
        Skip to content
      </a>

      <aside
        id="app-navigation"
        className={mobileOpen ? `${styles.sidebar} ${styles.sidebarOpen}` : styles.sidebar}
        role={mobileOpen ? "dialog" : undefined}
        aria-modal={mobileOpen || undefined}
        aria-label="Main navigation"
      >
        <Link href="/" className={styles.brand} aria-label="Signal Desk overview">
          <span className={styles.brandMark} aria-hidden="true">
            <Activity size={21} strokeWidth={2.2} />
          </span>
          <span className={styles.brandCopy}>
            <strong>Signal Desk</strong>
            <span>Revenue operations</span>
          </span>
        </Link>

        <div className={styles.workspaceLabel}>
          <span className={styles.workspaceDot} aria-hidden="true" />
          Revenue operations
        </div>

        <nav className={styles.navigation}>
          {visibleNavigationGroups.map((group) => (
            <section className={styles.navGroup} key={group.label} aria-label={group.label}>
              <h2 className={styles.navGroupLabel}>{group.label}</h2>
              <div className={styles.navItems}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isRouteActive(pathname, item.href);

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={active ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileOpenPath(null)}
                      title={item.description}
                    >
                      <Icon className={styles.navIcon} size={18} strokeWidth={1.9} aria-hidden="true" />
                      <span>{item.label}</span>
                      {active ? <span className={styles.activeMarker} aria-hidden="true" /> : null}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <div className={styles.sidebarFooterMark} aria-hidden="true">SD</div>
          <div>
            <strong>Signal Desk</strong>
            <span>Revenue operations workspace</span>
          </div>
        </div>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          className={styles.backdrop}
          aria-label="Close navigation menu"
          onClick={() => setMobileOpenPath(null)}
        />
      ) : null}

      <div className={styles.mainArea}>
        <header className={styles.topbar}>
          <div className={styles.topbarStart}>
            <button
              type="button"
              ref={menuButtonRef}
              className={styles.mobileMenuButton}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              aria-controls="app-navigation"
              onClick={() => setMobileOpenPath(mobileOpen ? null : pathname)}
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <div className={styles.breadcrumb} aria-label="Current page">
              <span>Workspace</span>
              <ChevronRight size={15} aria-hidden="true" />
              <strong>{activeItem?.label ?? "Workspace"}</strong>
            </div>
          </div>
          <div className={styles.accountTools}>
            <NotificationBell />
            <UserNav />
          </div>
        </header>

        <div id="app-content" data-app-content className={styles.content}>
          {children}
        </div>
      </div>
    </div>
  );
}
