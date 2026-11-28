
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  FileStack,
  ListChecks,
  FolderOpen,
  Upload,
  Download,
  Settings,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";

import { BRAND, TAGLINE, WORKSPACE_NAME } from "@/lib/brand";
import { usePortfolio } from "@/lib/portfolio";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { ConnectionBanner } from "@/components/ConnectionBanner";
import { cn } from "@/components/ui";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: "review";
};

const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/leases", label: "Leases", icon: FileStack },
      {
        href: "/review",
        label: "Review Queue",
        icon: ListChecks,
        badge: "review",
      },
    ],
  },
  {
    label: "Documents",
    items: [
      { href: "/documents", label: "All Documents", icon: FolderOpen },
      { href: "/upload", label: "Upload Document", icon: Upload },
    ],
  },
  {
    label: "Tools",
    items: [
      { href: "/exports", label: "Exports", icon: Download },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

function Sidebar({
  pathname,
  reviewCount,
  onNavigate,
}: {
  pathname: string;
  reviewCount: number;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col bg-sidebar">
      {/* Brand */}
      <div className="shrink-0 border-b border-border px-6 py-6">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="font-serif text-xl tracking-tight text-ink"
        >
          {BRAND}
        </Link>

        <p className="mt-0.5 text-eyebrow font-medium uppercase tracking-eyebrow text-ink-faint">
          Lease Intelligence
        </p>
      </div>

      {/* Navigation */}
      <nav
        aria-label="Primary"
        className="flex-1 overflow-y-auto px-3 py-5"
      >
        {NAV.map((section) => (
          <div key={section.label} className="mb-6">
            <p className="mb-1.5 px-3 text-eyebrow font-semibold uppercase tracking-eyebrow text-ink-faint">
              {section.label}
            </p>

            <div className="space-y-0.5">
              {section.items.map((item) => {
                const active =
                  pathname === item.href ||
                  pathname.startsWith(item.href + "/");

                const Icon = item.icon;
                const count =
                  item.badge === "review" ? reviewCount : 0;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] transition-colors",
                      active
                        ? "bg-brass-light/70 font-semibold text-ink"
                        : "text-ink-soft hover:bg-surface-sunken hover:text-ink"
                    )}
                  >
                    {active && (
                      <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-brass" />
                    )}

                    <Icon
                      size={16}
                      strokeWidth={1.75}
                      className={active ? "text-brass" : undefined}
                      aria-hidden
                    />

                    {item.label}

                    {count > 0 && (
                      <span
                        aria-label={`${count} fields need review`}
                        className="ml-auto rounded-full bg-amber-light px-1.5 py-px text-eyebrow font-semibold text-amber"
                      >
                        {count > 99 ? "99+" : count}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Workspace information */}
      <div className="shrink-0 border-t border-border px-4 py-4">
        <div className="flex items-center gap-2.5 rounded-md px-2 py-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-medium text-white">
            {WORKSPACE_NAME.charAt(0)}
          </div>

          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-ink">
              {WORKSPACE_NAME}
            </p>

            <p className="truncate text-xs text-ink-faint">
              {TAGLINE}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AppShell({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";

  const [drawerOpen, setDrawerOpen] = useState(false);

  const mainRef = useRef<HTMLElement>(null);

  const { stats } = usePortfolio();

  const reviewCount = stats?.fields_needing_review ?? 0;

  // Reset the main scroll position when navigating.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  // Close the mobile drawer when Escape is pressed.
  useEffect(() => {
    if (!drawerOpen) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [drawerOpen]);

  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      {/* Skip navigation link */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[70] focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border lg:block">
        <Sidebar
          pathname={pathname}
          reviewCount={reviewCount}
        />
      </aside>

      {/* Mobile navigation drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-ink/40 animate-fade-in"
            onClick={() => setDrawerOpen(false)}
          />

          {/* Drawer */}
          <div className="relative w-72 max-w-[85vw] bg-sidebar shadow-overlay animate-slide-in">
            <button
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 rounded-md p-1.5 text-ink-soft hover:bg-surface-sunken hover:text-ink"
            >
              <X size={18} />
            </button>

            <Sidebar
              pathname={pathname}
              reviewCount={reviewCount}
              onNavigate={() => setDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main application area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-surface px-4 sm:px-6 lg:px-10">
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            className="-ml-1 rounded-md p-1.5 text-ink-soft hover:bg-surface-sunken hover:text-ink lg:hidden"
          >
            <Menu size={20} />
          </button>

          <span className="font-serif text-lg text-ink sm:hidden">
            {BRAND}
          </span>

          <Breadcrumbs />
        </header>

        {/* Backend connection status */}
        <ConnectionBanner />

        {/* Page content */}
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="flex-1 overflow-y-auto focus:outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
