"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode } from "react";
import {
  LayoutDashboard,
  FileStack,
  ListChecks,
  Upload,
  FolderOpen,
  Download,
  Settings,
} from "lucide-react";

const NAV_SECTIONS = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/leases", label: "Leases", icon: FileStack },
      { href: "/review", label: "Review Queue", icon: ListChecks },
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

export default function AppShell({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen bg-bg">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 border-r border-border bg-sidebar flex flex-col shadow-[2px_0_8px_rgba(16,24,32,0.03)]">
        {/* Brand */}
        <div className="px-6 py-7 border-b border-border">
          <h1 className="font-serif text-xl text-ink tracking-tight">
            ClauseTrail
          </h1>

          <p className="text-[11px] text-ink-faint mt-0.5 tracking-wider uppercase font-medium">
            Lease Intelligence
          </p>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-5 overflow-y-auto">
          {NAV_SECTIONS.map((section) => (
            <div key={section.label} className="mb-6">
              <p className="px-3 mb-1.5 text-[10px] font-semibold text-ink-soft/70 tracking-wider uppercase">
                {section.label}
              </p>

              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const active =
                    pathname === item.href ||
                    pathname?.startsWith(item.href + "/");

                  const Icon = item.icon;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] transition-colors relative ${
                        active
                          ? "bg-brass-light/70 text-ink font-semibold"
                          : "text-ink-soft hover:bg-surface-raised hover:text-ink"
                      }`}
                    >
                      {active && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-brass rounded-full" />
                      )}

                      <Icon
                        size={16}
                        strokeWidth={1.75}
                        className={active ? "text-brass" : ""}
                        aria-hidden="true"
                      />

                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Workspace identity */}
        <div className="px-4 py-4 border-t border-border shrink-0">
          <div className="flex items-center gap-2.5 px-2 py-2 rounded-md hover:bg-surface-raised transition-colors cursor-pointer">
            <div className="w-7 h-7 rounded-full bg-ink text-white text-xs flex items-center justify-center font-medium">
              Z
            </div>

            <div className="min-w-0">
              <p className="text-[13px] text-ink font-medium truncate">
                Zeeshan's Workspace
              </p>

              <p className="text-[11px] text-ink-soft truncate">
                Every field cited.
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main workspace */}
      <main className="flex-1 overflow-y-auto">
        {/* Workspace header */}
        <div className="h-14 border-b border-border bg-surface/60 backdrop-blur-sm sticky top-0 z-10 flex items-center px-10">
          <p className="text-sm text-ink-soft">
            ClauseTrail Workspace
          </p>
        </div>

        {/* Page content */}
        <div>{children}</div>
      </main>
    </div>
  );
}