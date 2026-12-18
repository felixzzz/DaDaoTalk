"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Hash,
  Languages,
  Loader2,
  Mic,
  Pencil,
  PlayCircle,
  QrCode,
  StopCircle,
  Tablet,
  X,
} from "lucide-react";
import type {
  SessionStatus,
  TranslationDirection,
} from "@/db/schema";
import type { PublicSettings } from "@/lib/public-settings";
import { useLiveCapture } from "@/hooks/useLiveCapture";
import {
  mergeSegments,
  useSessionStream,
  type SegmentData,
  type SessionData,
  type SessionStatusUpdate,
} from "@/hooks/useSessionStream";
import { useWakeLock } from "@/hooks/useWakeLock";
import { AudioControlPanel } from "@/components/studio/AudioControlPanel";
import { RecordingsPanel } from "@/components/studio/RecordingsPanel";
import { TranscriptFeed } from "@/components/studio/TranscriptFeed";
import { QrModal } from "@/components/studio/QrModal";
import { ModeBadge, StatusBadge } from "@/components/StatusBadge";
import {
  formatSttSummary,
  formatTranslationSummary,
} from "@/lib/settings-display";

export default function OperatorStudioPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? "";

  const [session, setSession] = useState<SessionData | null>(null);
  const [initialSegments, setInitialSegments] = useState<SegmentData[]>([]);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Translation notes & quick text test
  const [contextNotes, setContextNotes] = useState("");
  const [savingContext, setSavingContext] = useState(false);
  const [contextSaved, setContextSaved] = useState(false);

  // Quick text test
  const [manualText, setManualText] = useState("");
  const [testingText, setTestingText] = useState(false);

  // QR modal, room code copy & feed auto-scroll
  const [qrModalMode, setQrModalMode] = useState<
    "participant" | "companion" | null
  >(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  // Inline session title edit
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [savingTitle, setSavingTitle] = useState(false);

  const captureSetDirectionRef = useRef<(d: TranslationDirection) => void>(
    () => {}
  );

  const handleStatusUpdate = useCallback((patch: SessionStatusUpdate) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        status: patch.status ?? prev.status,
        mode: patch.mode ?? prev.mode,
        direction: patch.direction ?? prev.direction,
        title: patch.title ?? prev.title,
        contextNotes:
          patch.contextNotes !== undefined
            ? patch.contextNotes
            : prev.contextNotes,
        endedAt: patch.endedAt !== undefined ? patch.endedAt : prev.endedAt,
      };
    });
    if (patch.direction) {
      captureSetDirectionRef.current(patch.direction);
    }
    if (patch.contextNotes !== undefined) {
      setContextNotes(patch.contextNotes);
    }
  }, []);

  const { segments, setSegments, connected: sseConnected } = useSessionStream({
    sessionId,
    initialSegments,
    enabled: Boolean(sessionId && !loading && !loadError),
    onStatusUpdate: handleStatusUpdate,
  });

  const handleCaptureSegment = useCallback(
    (segment: SegmentData) => {
      setSegments((prev) => mergeSegments(prev, [segment]));
    },
    [setSegments]
  );

  const capture = useLiveCapture({
    sessionId,
    settings,
    initialDirection: session?.direction ?? "auto",
    defaultSourceMode: session?.mode === "meeting" ? "mixed" : "mic",
    onSegment: handleCaptureSegment,
  });

  useEffect(() => {
    captureSetDirectionRef.current = capture.setDirection;
  }, [capture.setDirection]);

  // Keep screen awake while operator is actively recording
  useWakeLock(capture.isRecording);

  // Initial data fetch: session + settings
  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    setLoading(true);
    setLoadError(null);

    Promise.all([
      fetch(`/api/sessions/${encodeURIComponent(sessionId)}`).then(
        async (res) => {
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || "Sesi tidak ditemukan.");
          }
          return res.json();
        }
      ),
      fetch("/api/settings")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([sessionRes, settingsRes]) => {
        if (!active) return;
        const s: SessionData = sessionRes.session;
        setSession(s);
        setContextNotes(s.contextNotes ?? "");

        const loadedSegments: SegmentData[] = Array.isArray(sessionRes.segments)
          ? sessionRes.segments
          : [];
        setInitialSegments(loadedSegments);

        if (settingsRes) {
          setSettings(settingsRes);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : "Gagal memuat sesi."
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId]);

  const handleDirectionChange = async (nextDir: TranslationDirection) => {
    capture.setDirection(nextDir);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ direction: nextDir }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
      }
    } catch {
      // Keep local selection
    }
  };

  const handleSaveContext = async () => {
    setSavingContext(true);
    setContextSaved(false);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contextNotes }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
        setContextSaved(true);
        setTimeout(() => setContextSaved(false), 2500);
      }
    } finally {
      setSavingContext(false);
    }
  };

  const handleToggleSessionStatus = async () => {
    if (!session) return;
    const nextStatus: SessionStatus =
      session.status === "live" ? "ended" : "live";
    if (nextStatus === "ended" && capture.isRecording) {
      capture.stop();
    }
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
      }
    } catch {
      // ignore
    }
  };

  const handleManualTextTest = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed || testingText) return;
    setTestingText(true);
    capture.setAudioError(null);

    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/audio`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            manualText: trimmed,
            direction: capture.direction,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        capture.setAudioError(data.error || "Gagal menerjemahkan teks uji.");
        return;
      }
      if (!data.skipped && data.segment) {
        setSegments((prev) => mergeSegments(prev, [data.segment]));
      }
      setManualText("");
    } catch (err: unknown) {
      capture.setAudioError(
        err instanceof Error ? err.message : "Gagal menghubungi server AI."
      );
    } finally {
      setTestingText(false);
    }
  };

  const handleSaveEdit = async (
    segmentId: string,
    draft: { textId: string; textZhTw: string; pinyin: string }
  ) => {
    const res = await fetch(
      `/api/sessions/${encodeURIComponent(sessionId)}/segments/${encodeURIComponent(segmentId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      }
    );
    if (res.ok) {
      const data = await res.json();
      if (data.segment) {
        setSegments((prev) =>
          prev.map((s) => (s.id === data.segment.id ? data.segment : s))
        );
      }
    }
  };

  const handleDeleteSegment = async (segmentId: string) => {
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/segments/${encodeURIComponent(segmentId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setSegments((prev) => prev.filter((s) => s.id !== segmentId));
      }
    } catch {
      // ignore
    }
  };

  const handleStartEditTitle = () => {
    if (!session) return;
    setTitleDraft(session.title);
    setIsEditingTitle(true);
  };

  const handleSaveTitle = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!session) return;
    const trimmed = titleDraft.trim();
    if (!trimmed) return;
    if (trimmed === session.title) {
      setIsEditingTitle(false);
      return;
    }
    setSavingTitle(true);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: trimmed }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
        setIsEditingTitle(false);
      }
    } catch {
      // keep editing state on network error
    } finally {
      setSavingTitle(false);
    }
  };

  const handleCopyRoomCode = async () => {
    if (!session?.roomCode || typeof navigator === "undefined") return;
    try {
      await navigator.clipboard.writeText(session.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const sttSummary = formatSttSummary(settings);
  const translationSummary = formatTranslationSummary(settings);

  const missingApiKey =
    settings !== null &&
    ((settings.aiProvider === "gemini" && !settings.hasGeminiKey) ||
      (settings.aiProvider === "openrouter" && !settings.hasOpenrouterKey) ||
      (settings.aiProvider === "nvidia" && !settings.hasNvidiaKey));

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-8">
        <div className="space-y-3 text-center">
          <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#c96a22]" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Memuat Operator Studio...
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Sesi Tidak Ditemukan
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {loadError}
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 lg:px-8">
      {/* Studio Command Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-start gap-3 sm:items-center">
          <Link
            href="/"
            className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-zinc-500 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
            title="Kembali ke Dashboard"
            aria-label="Kembali ke Dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {isEditingTitle ? (
                <form
                  onSubmit={(e) => void handleSaveTitle(e)}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    maxLength={200}
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setIsEditingTitle(false);
                    }}
                    aria-label="Judul sesi"
                    className="w-56 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-sm font-semibold text-zinc-900 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-50 sm:w-72"
                  />
                  <button
                    type="submit"
                    disabled={savingTitle || !titleDraft.trim()}
                    title="Simpan judul"
                    aria-label="Simpan judul"
                    className="inline-flex items-center justify-center rounded-lg bg-[#c96a22] p-1.5 text-white transition-colors hover:bg-[#b35a17] disabled:opacity-50 cursor-pointer"
                  >
                    {savingTitle ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingTitle(false)}
                    disabled={savingTitle}
                    title="Batal"
                    aria-label="Batal ubah judul"
                    className="inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 text-zinc-500 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex min-w-0 items-center gap-1.5">
                  <h1 className="truncate text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
                    {session.title}
                  </h1>
                  <button
                    type="button"
                    onClick={handleStartEditTitle}
                    title="Ubah judul sesi"
                    aria-label="Ubah judul sesi"
                    className="shrink-0 rounded-lg p-1 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-[#c96a22] dark:hover:text-[#e08238] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <StatusBadge status={session.status} />
              <ModeBadge mode={session.mode} />
              <button
                type="button"
                onClick={() => void handleCopyRoomCode()}
                title="Salin kode ruangan"
                className="font-mono-code inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-zinc-700 transition-colors hover:border-[var(--border-strong)] dark:text-zinc-300 cursor-pointer"
              >
                <Hash className="h-3 w-3 text-zinc-400" />
                <span>{session.roomCode}</span>
                {copiedCode ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3 text-zinc-400" />
                )}
              </button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                Operator Studio · Transkrip &amp; Terjemahan Kontekstual ID ↔{" "}
                <span className="font-zh">繁體中文</span>
              </span>
              {sttSummary && (
                <Link
                  href="/settings?tab=stt"
                  title={
                    sttSummary.isReady
                      ? `Mesin STT aktif (${sttSummary.transportLabel}) — klik untuk ubah`
                      : "Kredensial STT belum lengkap — klik untuk atur"
                  }
                  className={`font-mono-code inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85 ${
                    sttSummary.isReady
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <Mic className="h-3 w-3 shrink-0" />
                  <span>{sttSummary.badgeText}</span>
                </Link>
              )}
              {translationSummary && (
                <Link
                  href="/settings?tab=ai"
                  title={
                    translationSummary.isReady
                      ? "Model AI Terjemahan aktif — klik untuk ubah"
                      : "API Key AI Terjemahan belum diisi — klik untuk atur"
                  }
                  className={`font-mono-code inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85 ${
                    translationSummary.isReady
                      ? "border-[#c96a22]/25 bg-[#c96a22]/10 text-[#b35a17] dark:border-[#e08238]/30 dark:bg-[#e08238]/15 dark:text-[#e08238]"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <Languages className="h-3 w-3 shrink-0" />
                  <span>{translationSummary.badgeText}</span>
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setQrModalMode("participant")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5 text-zinc-400" />
            QR Peserta
          </button>

          <button
            type="button"
            onClick={() => setQrModalMode("companion")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
            QR Companion
          </button>

          <a
            href={`/companion/${session.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
          >
            <Tablet className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
            Companion
          </a>

          <a
            href={`/projector/${session.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#e08238] dark:text-[#c96a22]" />
            Layar Proyektor
          </a>

          <button
            type="button"
            onClick={() => void handleToggleSessionStatus()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
              session.status === "live"
                ? "border-rose-500/25 bg-[var(--bg-surface)] text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                : "border-emerald-500/25 bg-[var(--bg-surface)] text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
            }`}
          >
            {session.status === "live" ? (
              <>
                <StopCircle className="h-3.5 w-3.5" />
                Akhiri Sesi
              </>
            ) : (
              <>
                <PlayCircle className="h-3.5 w-3.5" />
                Aktifkan Lagi
              </>
            )}
          </button>

          <Link
            href={`/session/${session.id}/minutes`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#c96a22] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#b35a17] cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            Notulensi
          </Link>
        </div>
      </div>

      {/* Warning banner if API key missing */}
      {missingApiKey && (
        <div className="flex flex-col justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 sm:flex-row sm:items-center sm:text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#c96a22] dark:text-[#e08238]" />
            <span>
              API Key untuk provider aktif (
              <strong>
                {settings?.aiProvider === "openrouter"
                  ? "OpenRouter"
                  : settings?.aiProvider === "nvidia"
                    ? "NVIDIA NIM"
                    : "Google Gemini"}
              </strong>
              ) belum dikonfigurasi. Terjemahan AI tidak akan berjalan sebelum
              diisi.
            </span>
          </div>
          <Link
            href="/settings"
            className="shrink-0 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 cursor-pointer"
          >
            Buka Pengaturan
          </Link>
        </div>
      )}

      {/* Non-blocking gRPC fallback notice */}
      {capture.sttFallbackNotice && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 sm:text-sm">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#c96a22] dark:text-[#e08238]" />
            <span>{capture.sttFallbackNotice}</span>
          </div>
          <button
            type="button"
            onClick={capture.dismissFallbackNotice}
            className="text-[#c96a22] hover:opacity-75 cursor-pointer"
            aria-label="Tutup pemberitahuan fallback"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Error banner */}
      {capture.audioError && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 sm:text-sm">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{capture.audioError}</span>
          </div>
          <button
            type="button"
            onClick={() => capture.setAudioError(null)}
            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            aria-label="Tutup pesan galat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <AudioControlPanel
          sourceMode={capture.sourceMode}
          onSourceModeChange={capture.setSourceMode}
          micDevices={capture.micDevices}
          selectedDeviceId={capture.selectedDeviceId}
          onSelectDevice={capture.setSelectedDeviceId}
          onRefreshDevices={() => void capture.refreshDevices()}
          isRecording={capture.isRecording}
          streamingStatus={capture.streamingStatus}
          onStartRecording={() => void capture.start()}
          onStopRecording={capture.stop}
          levels={capture.levels}
          vadRmsThreshold={capture.vadRmsThreshold}
          onVadThresholdChange={capture.setVadThreshold}
          isProcessingAI={capture.isProcessingAI}
          queueCount={capture.queueCount}
          droppedChunksCount={capture.droppedChunksCount}
          onDismissDroppedWarning={capture.resetDroppedChunks}
          direction={capture.direction}
          onDirectionChange={(dir) => void handleDirectionChange(dir)}
          showPinyin={capture.showPinyin}
          onTogglePinyin={() => capture.setShowPinyin((v) => !v)}
          contextNotes={contextNotes}
          onContextNotesChange={setContextNotes}
          onSaveContext={() => void handleSaveContext()}
          savingContext={savingContext}
          contextSaved={contextSaved}
          manualText={manualText}
          onManualTextChange={setManualText}
          onManualTextSubmit={(e) => void handleManualTextTest(e)}
          testingText={testingText}
        />

        <div className="space-y-4 lg:col-span-8">
          {capture.isRecording &&
            (capture.partialTranscript ||
              capture.streamingStatus === "sleeping") && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
                <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="font-semibold uppercase tracking-wider">
                    {capture.streamingStatus === "sleeping"
                      ? "Auto-Sleep Aktif (0 kredit)"
                      : "Mendengarkan (Live STT)"}
                  </span>
                  {capture.partialLang && (
                    <span className="font-mono-code rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px]">
                      {capture.partialLang}
                    </span>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                  {capture.partialTranscript || (
                    <span className="text-zinc-400 dark:text-zinc-500">
                      Menunggu suara pembicara...
                    </span>
                  )}
                </p>
              </div>
            )}

          <TranscriptFeed
            segments={segments}
            showPinyin={capture.showPinyin}
            sseConnected={sseConnected}
            autoScroll={autoScroll}
            onAutoScrollChange={setAutoScroll}
            onSaveEdit={handleSaveEdit}
            onDeleteSegment={handleDeleteSegment}
          />

          <RecordingsPanel sessionId={session.id} />
        </div>
      </div>

      <QrModal
        open={qrModalMode !== null}
        roomCode={session.roomCode}
        onClose={() => setQrModalMode(null)}
        {...(qrModalMode === "companion"
          ? {
              path: `/companion/${session.id}`,
              heading: "QR Companion Mode",
              description:
                "Pindai QR ini dari tablet penerjemah di mimbar untuk membuka Companion Mode (memerlukan login PIN operator jika aktif).",
            }
          : {})}
      />
    </div>
  );
}
