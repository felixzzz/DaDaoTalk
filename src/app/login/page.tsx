"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Loader2, Lock } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/";
  }
  return raw;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/auth", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (!data.authRequired || data.authenticated) {
          router.replace(nextPath);
          return;
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [nextPath, router]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!pin.trim() || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "PIN operator tidak valid.");
        setSubmitting(false);
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server. Silakan coba lagi.");
      setSubmitting(false);
    }
  }

  return (
    <main className="bg-dot-grid flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 shadow-xl">
        <div className="mb-6 flex flex-col items-start gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-zinc-900 dark:text-zinc-100">
              <BrandMark className="h-5 w-5" />
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[#c96a22] dark:text-[#e08238]">
              <Lock className="h-4.5 w-4.5" />
            </span>
          </div>
          <div>
            <p className="font-zh text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
              DaDaoTalk · 操作員驗證
            </p>
            <h1 className="mt-1 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Akses Operator DaDaoTalk
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Masukkan PIN operator untuk mengelola sesi, glosarium, dan
              pengaturan studio.
            </p>
          </div>
        </div>

        {checking ? (
          <div className="flex items-center justify-center py-8 text-sm text-zinc-500 dark:text-zinc-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#c96a22]" />
            Memeriksa status sesi...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="operator-pin"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
              >
                PIN Operator
              </label>
              <input
                id="operator-pin"
                type="password"
                inputMode="text"
                autoComplete="current-password"
                autoFocus
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Masukkan PIN..."
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none transition focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !pin.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memverifikasi...
                </>
              ) : (
                <>
                  Masuk
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}

        <p className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-xs leading-relaxed text-zinc-400 dark:text-zinc-500">
          Tampilan jamaah (<span className="font-mono-code">/room/*</span>) dan
          proyektor (<span className="font-mono-code">/projector/*</span>) tetap
          dapat diakses tanpa PIN.
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4 py-12">
          <div className="flex items-center text-sm text-zinc-500 dark:text-zinc-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#c96a22]" />
            Memuat...
          </div>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
