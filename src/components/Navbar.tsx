"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookOpen,
  HelpCircle,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/glossary", label: "Kamus Istilah", icon: BookOpen },
  { href: "/settings", label: "Pengaturan", icon: Settings },
  { href: "/guide", label: "Panduan", icon: HelpCircle },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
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
    return null;
  }

  return (
    <header className="no-print sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-zinc-900 transition-opacity hover:opacity-80"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-600 text-white">
            <Languages className="h-4 w-4" />
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-[15px] font-semibold tracking-tight text-zinc-900">
              DaDaoTalk
            </span>
            <span className="font-zh hidden text-[11px] font-medium text-zinc-400 sm:inline">
              ID ↔ 繁體中文
            </span>
          </div>
        </Link>

        {/* Desktop navigation */}
        <div className="hidden items-center gap-1 md:flex">
          <nav aria-label="Navigasi utama" className="flex items-center gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const isActive =
                href === "/"
                  ? pathname === "/"
                  : pathname === href || pathname?.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`relative inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-amber-50/90 text-amber-700"
                      : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? "text-amber-600" : "text-zinc-400"
                    }`}
                  />
                  {label}
                </Link>
              );
            })}
          </nav>

          {showLogout && (
            <>
              <span
                aria-hidden="true"
                className="mx-1.5 h-4 w-px bg-zinc-200/90"
              />
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={loggingOut}
                title="Keluar"
                aria-label="Keluar"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar</span>
              </button>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-lg p-2 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 md:hidden"
          aria-label={mobileOpen ? "Tutup menu" : "Buka menu"}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? (
            <X className="h-5 w-5" />
          ) : (
            <Menu className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* Mobile navigation dropdown */}
      {mobileOpen && (
        <nav
          aria-label="Navigasi seluler"
          className="border-t border-zinc-200/80 bg-white px-4 py-3 shadow-xs md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const isActive =
                href === "/"
                  ? pathname === "/"
                  : pathname === href || pathname?.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-amber-50/90 text-amber-700"
                      : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? "text-amber-600" : "text-zinc-400"
                    }`}
                  />
                  {label}
                </Link>
              );
            })}

            {showLogout && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={loggingOut}
                className="mt-1 flex items-center gap-3 border-t border-zinc-100 px-3 pt-3 pb-1.5 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4 text-zinc-400" />
                Keluar
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
