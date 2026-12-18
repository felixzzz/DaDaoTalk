"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Film,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { useTheme } from "@/components/ThemeProvider";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", labelZh: "控制台", icon: LayoutDashboard },
  { href: "/video", label: "Video & Link", labelZh: "影片轉錄", icon: Film },
  { href: "/glossary", label: "Kamus Istilah", labelZh: "術語庫", icon: BookOpen },
  { href: "/settings", label: "Pengaturan", labelZh: "系統設定", icon: Settings },
  { href: "/guide", label: "Panduan", labelZh: "操作指南", icon: HelpCircle },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const isHidden =
    pathname?.startsWith("/projector") ||
    pathname?.startsWith("/room") ||
    pathname === "/login";

  useEffect(() => {
    if (isHidden) return;
    let active = true;
    fetch("/api/auth", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setShowLogout(Boolean(data.authRequired && data.authenticated));
      })
      .catch(() => {
        // Auth endpoint unavailable or disabled; keep logout hidden.
      });
    return () => {
      active = false;
    };
  }, [isHidden]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth", { method: "DELETE" });
    } catch {
      // Redirect even if network hiccups
    } finally {
      setLoggingOut(false);
      setMobileOpen(false);
      router.replace("/login");
      router.refresh();
    }
  };

  if (isHidden) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Left Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xl lg:flex">
        {/* Brand Header */}
        <div className="flex h-16 items-center px-5 border-b border-[var(--border-subtle)]">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-zinc-900 dark:text-zinc-100 transition-opacity hover:opacity-80 cursor-pointer"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-zinc-900 dark:text-zinc-100">
              <BrandMark className="h-4.5 w-4.5" />
            </span>
            <div className="flex flex-col">
              <span className="text-[14px] font-semibold tracking-tight leading-none">
                DaDaoTalk
              </span>
              <span className="font-zh mt-1 text-[10px] font-medium tracking-wider text-zinc-400 dark:text-zinc-500 leading-none">
                ID ↔ 繁體中文
              </span>
            </div>
          </Link>
        </div>

        {/* Primary Nav */}
        <div className="flex-1 overflow-y-auto px-3 py-5">
          <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
            Studio
          </p>
          <nav aria-label="Navigasi utama" className="space-y-1">
            {NAV_ITEMS.map(({ href, label, labelZh, icon: Icon }) => {
              const isActive =
                href === "/"
                  ? pathname === "/" || pathname?.startsWith("/session")
                  : pathname === href || pathname?.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96a22]/40 ${
                    isActive
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-xs"
                      : "text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors ${
                        isActive
                          ? "text-[#e08238] dark:text-[#c96a22]"
                          : "text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-300"
                      }`}
                    />
                    <span>{label}</span>
                  </span>
                  <span
                    className={`font-zh text-[10px] ${
                      isActive
                        ? "text-zinc-300 dark:text-zinc-600"
                        : "text-zinc-400/80 dark:text-zinc-600"
                    }`}
                  >
                    {labelZh}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Utility Footer */}
        <div className="border-t border-[var(--border-subtle)] p-3 space-y-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96a22]/40"
            aria-label={
              theme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode gelap"
            }
          >
            <span className="flex items-center gap-2.5">
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-zinc-500" />
              )}
              <span>{theme === "dark" ? "Mode Terang" : "Mode Gelap"}</span>
            </span>
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
              {theme === "dark" ? "Dark" : "Light"}
            </span>
          </button>

          {showLogout && (
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              title="Keluar"
              aria-label="Keluar"
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-zinc-500 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:text-zinc-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96a22]/40"
            >
              <LogOut className="h-4 w-4" />
              <span>Keluar Sesi</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile & Tablet Top Header */}
      <header className="no-print sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-zinc-900 dark:text-zinc-100 transition-opacity hover:opacity-80 cursor-pointer"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)]">
              <BrandMark className="h-4 w-4" />
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold tracking-tight">
                DaDaoTalk
              </span>
              <span className="font-zh hidden text-[11px] font-medium text-zinc-400 sm:inline">
                ID ↔ 繁體中文
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
              aria-label={
                theme === "dark"
                  ? "Aktifkan mode terang"
                  : "Aktifkan mode gelap"
              }
              title={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
              aria-label={mobileOpen ? "Tutup menu" : "Buka menu"}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? (
                <X className="h-4.5 w-4.5" />
              ) : (
                <Menu className="h-4.5 w-4.5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile navigation dropdown */}
        {mobileOpen && (
          <nav
            aria-label="Navigasi seluler"
            className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-sm"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map(({ href, label, labelZh, icon: Icon }) => {
                const isActive =
                  href === "/"
                    ? pathname === "/" || pathname?.startsWith("/session")
                    : pathname === href || pathname?.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon
                        className={`h-4 w-4 ${
                          isActive
                            ? "text-[#e08238] dark:text-[#c96a22]"
                            : "text-zinc-400"
                        }`}
                      />
                      <span>{label}</span>
                    </span>
                    <span className="font-zh text-xs opacity-60">
                      {labelZh}
                    </span>
                  </Link>
                );
              })}

              {showLogout && (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  disabled={loggingOut}
                  className="mt-1 flex items-center gap-3 border-t border-[var(--border-subtle)] px-3 pt-3 pb-1.5 text-sm font-medium text-rose-600 dark:text-rose-400 transition-colors hover:opacity-80 disabled:opacity-50 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  Keluar
                </button>
              )}
            </div>
          </nav>
        )}
      </header>

      {/* Main Content Area */}
      <div className="print-reset-layout lg:pl-[240px]">
        <div className="min-h-[calc(100vh-3.5rem)] lg:min-h-screen">
          {children}
        </div>
      </div>
    </div>
  );
}
