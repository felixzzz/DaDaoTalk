"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, Info, Loader2, X } from "lucide-react";
import type { TranslationDirection } from "@/db/schema";
import { SessionRecorder, type SessionRecorderSnapshot } from "@/lib/audio/session-recorder";
import type { PublicSettings } from "@/lib/public-settings";
import {
  createStopwatchState,
  getElapsedMs,
  pauseStopwatch,
  resetStopwatch,
  resumeStopwatch,
  startStopwatch,
  type StopwatchState,
} from "@/lib/companion/stopwatch";
import { useLiveCapture } from "@/hooks/useLiveCapture";
import {
  mergeSegments,
  useSessionStream,
  type SegmentData,
  type SessionData,
  type SessionStatusUpdate,
} from "@/hooks/useSessionStream";
import { useWakeLock } from "@/hooks/useWakeLock";
import {
  CompanionControlBar,
  type CompanionRunStatus,
} from "@/components/companion/CompanionControlBar";
import {
  CompanionPanels,
  type CompanionMode,
} from "@/components/companion/CompanionPanels";
import { CompanionSummaryModal } from "@/components/companion/CompanionSummaryModal";
import { CompanionTopBar } from "@/components/companion/CompanionTopBar";

const FONT_STEP_STORAGE_KEY = "dadaotalk.companion.fontStep";

interface SummaryData {
  durationMs: number;
  newSegmentsCount: number;
  hasLocalBlob: boolean;
}

export default function CompanionPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? "";

  const [session, setSession] = useState<SessionData | null>(null);
  const [initialSegments, setInitialSegments] = useState<SegmentData[]>([]);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Display state
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [fontStep, setFontStep] = useState<number>(2);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Companion operational state
  const [companionMode, setCompanionMode] = useState<CompanionMode>("capture");
  const companionModeRef = useRef<CompanionMode>("capture");
  const [runStatus, setRunStatus] = useState<CompanionRunStatus>("idle");
  const [isBusy, setIsBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Stopwatch state
  const [stopwatch, setStopwatch] = useState<StopwatchState>(() =>
    createStopwatchState()
  );
  const [elapsedMs, setElapsedMs] = useState(0);

  // Session recorder state
  const [recordingSupported, setRecordingSupported] = useState(false);
  const [recordingEnabled, setRecordingEnabled] = useState(false);
  const [recorderState, setRecorderState] =
    useState<SessionRecorderSnapshot | null>(null);
  const recorderRef = useRef<SessionRecorder | null>(null);
  const followStreamRef = useRef<MediaStream | null>(null);
  const followMeterStopRef = useRef<(() => void) | null>(null);
  const [followVuLevel, setFollowVuLevel] = useState(0);

  // Summary modal state
  const baselineSegmentCountRef = useRef(0);
  const [summaryData, setSummaryData] = useState<SummaryData | null>(null);
  const [endingSession, setEndingSession] = useState(false);

  useEffect(() => {
    companionModeRef.current = companionMode;
  }, [companionMode]);

  // Check MediaRecorder support and persisted fontStep on client mount
  useEffect(() => {
    setRecordingSupported(SessionRecorder.isSupported());
    try {
      const saved = window.localStorage.getItem(FONT_STEP_STORAGE_KEY);
      if (saved !== null) {
        const parsed = Number.parseInt(saved, 10);
        if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 5) {
          setFontStep(parsed);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const updateFontStep = useCallback((updater: (prev: number) => number) => {
    setFontStep((prev) => {
      const next = Math.min(5, Math.max(0, updater(prev)));
      try {
        window.localStorage.setItem(FONT_STEP_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore browser fullscreen denial
    }
  }, []);

  // Keep screen awake while Companion is actively running
  useWakeLock(runStatus === "running");

  // Load initial session & settings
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
        setSession(sessionRes.session ?? null);
        const loadedSegments: SegmentData[] = Array.isArray(
          sessionRes.segments
        )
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

  const captureSetDirectionRef = useRef<
    ((d: TranslationDirection) => void) | null
  >(null);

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
      captureSetDirectionRef.current?.(patch.direction);
    }
  }, []);

  const {
    segments,
    setSegments,
    connected: sseConnected,
  } = useSessionStream({
    sessionId,
    initialSegments,
    enabled: Boolean(sessionId && !loading && !loadError),
    onStatusUpdate: handleStatusUpdate,
  });

  const handleCapturedSegment = useCallback(
    (seg: SegmentData) => {
      setSegments((prev) => mergeSegments(prev, [seg]));
    },
    [setSegments]
  );

  const handleStreamsChanged = useCallback((streams: MediaStream[]) => {
    if (companionModeRef.current === "capture") {
      recorderRef.current?.attachStreams(streams);
    }
  }, []);

  const capture = useLiveCapture({
    sessionId,
    settings,
    initialDirection: session?.direction ?? "auto",
    defaultSourceMode: "mic",
    onSegment: handleCapturedSegment,
    onStreamsChanged: handleStreamsChanged,
  });

  useEffect(() => {
    captureSetDirectionRef.current = capture.setDirection;
  }, [capture.setDirection]);

  // Stopwatch ticker
  useEffect(() => {
    setElapsedMs(getElapsedMs(stopwatch));
    if (stopwatch.status !== "running") return;
    const timer = window.setInterval(() => {
      setElapsedMs(getElapsedMs(stopwatch));
    }, 250);
    return () => window.clearInterval(timer);
  }, [stopwatch]);

  // Helper: start a lightweight VU meter on a follow-mode MediaStream
  const startFollowVuMeter = useCallback((stream: MediaStream) => {
    followMeterStopRef.current?.();
    followMeterStopRef.current = null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let rafId = 0;
      let stopped = false;

      const tick = () => {
        if (stopped) return;
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const sample = (data[i] - 128) / 128;
          sumSq += sample * sample;
        }
        const rms = Math.sqrt(sumSq / data.length);
        setFollowVuLevel(Math.min(1, rms * 4.5));
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);

      followMeterStopRef.current = () => {
        stopped = true;
        window.cancelAnimationFrame(rafId);
        try {
          source.disconnect();
        } catch {
          // ignore
        }
        void ctx.close().catch(() => {});
        setFollowVuLevel(0);
      };
    } catch {
      setFollowVuLevel(0);
    }
  }, []);

  const stopFollowResources = useCallback(() => {
    followMeterStopRef.current?.();
    followMeterStopRef.current = null;
    if (followStreamRef.current) {
      for (const track of followStreamRef.current.getTracks()) {
        track.stop();
      }
      followStreamRef.current = null;
    }
    setFollowVuLevel(0);
  }, []);

  // Cleanup recorder & follow stream on unmount
  useEffect(() => {
    return () => {
      stopFollowResources();
      if (recorderRef.current) {
        recorderRef.current.dispose();
        recorderRef.current = null;
      }
    };
  }, [stopFollowResources]);

  // Warn before closing/reloading while running or recorder active
  const isRecorderActive =
    recorderState?.status === "recording" || recorderState?.status === "paused";
  const shouldWarnBeforeUnload = runStatus === "running" || isRecorderActive;

  useEffect(() => {
    if (!shouldWarnBeforeUnload) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [shouldWarnBeforeUnload]);

  const handleDirectionChange = useCallback(
    async (nextDir: TranslationDirection) => {
      capture.setDirection(nextDir);
      setSession((prev) => (prev ? { ...prev, direction: nextDir } : prev));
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
    },
    [capture, sessionId]
  );

  // Start flow
  const handleStart = async () => {
    if (isBusy || runStatus !== "idle") return;
    setIsBusy(true);
    setLocalError(null);
    capture.setAudioError(null);
    setSummaryData(null);

    try {
      baselineSegmentCountRef.current = segments.length;

      // Instantiate recorder synchronously during user gesture if enabled
      let recorder: SessionRecorder | null = null;
      if (recordingEnabled && recordingSupported) {
        if (recorderRef.current) {
          recorderRef.current.dispose();
          recorderRef.current = null;
        }
        recorder = new SessionRecorder({
          sessionId,
          source: "companion",
          onStateChange: setRecorderState,
        });
        recorderRef.current = recorder;
        setRecorderState(recorder.getSnapshot());
      } else {
        setRecorderState(null);
      }

      if (companionMode === "capture") {
        await capture.start();
        const activeStreams = capture.getActiveStreams();
        if (activeStreams.length === 0) {
          // Capture failed to open microphone; clean up recorder
          if (recorder) {
            recorder.dispose();
            recorderRef.current = null;
            setRecorderState(null);
          }
          return;
        }
        if (recorder) {
          recorder.attachStreams(activeStreams);
          await recorder.start();
        }
      } else if (recorder) {
        // Follow mode + recording enabled
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          throw new Error("Browser ini tidak mendukung akses mikrofon.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: capture.selectedDeviceId
            ? { deviceId: { exact: capture.selectedDeviceId } }
            : true,
        });
        followStreamRef.current = stream;
        startFollowVuMeter(stream);
        void capture.refreshDevices();
        recorder.attachStreams([stream]);
        await recorder.start();
      }

      const started = startStopwatch(resetStopwatch());
      setStopwatch(started);
      setElapsedMs(0);
      setRunStatus("running");
    } catch (err: unknown) {
      capture.stop();
      stopFollowResources();
      if (recorderRef.current) {
        recorderRef.current.dispose();
        recorderRef.current = null;
        setRecorderState(null);
      }
      setLocalError(
        err instanceof Error
          ? err.message
          : "Gagal memulai Companion Mode. Periksa izin mikrofon."
      );
    } finally {
      setIsBusy(false);
    }
  };

  // Pause flow
  const handlePause = () => {
    if (isBusy || runStatus !== "running") return;
    if (companionMode === "capture") {
      capture.stop();
    }
    recorderRef.current?.pause();
    const now = Date.now();
    const paused = pauseStopwatch(stopwatch, now);
    setStopwatch(paused);
    setElapsedMs(getElapsedMs(paused, now));
    setRunStatus("paused");
  };

  // Resume flow
  const handleResume = async () => {
    if (isBusy || runStatus !== "paused") return;
    setIsBusy(true);
    setLocalError(null);
    capture.setAudioError(null);

    try {
      if (companionMode === "capture") {
        await capture.start();
        const activeStreams = capture.getActiveStreams();
        if (activeStreams.length === 0) {
          return;
        }
        recorderRef.current?.attachStreams(activeStreams);
      }
      recorderRef.current?.resume();
      const resumed = resumeStopwatch(stopwatch);
      setStopwatch(resumed);
      setRunStatus("running");
    } catch (err: unknown) {
      setLocalError(
        err instanceof Error ? err.message : "Gagal melanjutkan perekaman."
      );
    } finally {
      setIsBusy(false);
    }
  };

  // Finish flow
  const handleFinish = async () => {
    if (isBusy || runStatus === "idle") return;
    setIsBusy(true);

    try {
      const finalDurationMs = getElapsedMs(stopwatch);
      capture.stop();
      stopFollowResources();

      if (recorderRef.current) {
        const finalSnap = await recorderRef.current.stop();
        setRecorderState(finalSnap);
      }

      setStopwatch(resetStopwatch());
      setElapsedMs(0);
      setRunStatus("idle");

      const newSegmentsCount = Math.max(
        0,
        segments.length - baselineSegmentCountRef.current
      );
      const hasLocalBlob = Boolean(recorderRef.current?.getLocalBlob());

      setSummaryData({
        durationMs: finalDurationMs,
        newSegmentsCount,
        hasLocalBlob,
      });
    } catch (err: unknown) {
      setLocalError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menghentikan rekaman."
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownloadRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    const blob = recorder.getLocalBlob();
    if (!blob) return;

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = recorder.suggestedFilename();
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleEndSession = async () => {
    if (!session || endingSession) return;
    setEndingSession(true);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "ended" }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
      }
    } catch {
      // ignore
    } finally {
      setEndingSession(false);
    }
  };

  const handleCloseSummary = () => {
    setSummaryData(null);
    if (recorderRef.current) {
      recorderRef.current.dispose();
      recorderRef.current = null;
    }
    setRecorderState(null);
  };

  const isDark = theme === "dark";
  const activeError = localError || capture.audioError;
  const vuLevel =
    companionMode === "follow" && runStatus === "running"
      ? followVuLevel
      : capture.levels.mixed;

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a0c] text-zinc-200">
        <div className="space-y-3 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#e08238]" />
          <p className="text-sm text-zinc-400">Memuat Companion Mode...</p>
        </div>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a0c] p-6 text-zinc-100">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#121215] p-6 text-center">
          <h1 className="text-lg font-semibold">Sesi Tidak Ditemukan</h1>
          <p className="text-sm text-zinc-400">
            {loadError || "Periksa kembali tautan Companion Mode."}
          </p>
          <Link
            href="/"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#c96a22] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#b35a17]"
          >
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden transition-colors duration-200 ${
        isDark
          ? "bg-[#0a0a0c] text-zinc-50"
          : "bg-[#f6f6f3] text-zinc-900"
      }`}
    >
      <CompanionTopBar
        sessionId={session.id}
        title={session.title}
        sseConnected={sseConnected}
        elapsedMs={elapsedMs}
        isDark={isDark}
        fontStep={fontStep}
        isFullscreen={isFullscreen}
        vuLevel={vuLevel}
        recorderState={recorderState}
        recordingEnabled={recordingEnabled}
        onDecrementFont={() => updateFontStep((s) => s - 1)}
        onIncrementFont={() => updateFontStep((s) => s + 1)}
        onToggleTheme={() =>
          setTheme((prev) => (prev === "dark" ? "light" : "dark"))
        }
        onToggleFullscreen={() => void toggleFullscreen()}
      />

      {/* Alert Banners */}
      {(activeError || capture.sttFallbackNotice) && (
        <div className="shrink-0 space-y-2 px-3 pt-2.5 sm:px-4">
          {activeError && (
            <div
              role="alert"
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm ${
                isDark
                  ? "border-rose-500/30 bg-rose-500/15 text-rose-200"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                <span>{activeError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  capture.setAudioError(null);
                }}
                aria-label="Tutup pesan kesalahan"
                className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg hover:bg-black/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {capture.sttFallbackNotice && (
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm ${
                isDark
                  ? "border-amber-500/30 bg-amber-500/15 text-amber-200"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Info className="h-4 w-4 shrink-0 text-amber-500" />
                <span>{capture.sttFallbackNotice}</span>
              </div>
              <button
                type="button"
                onClick={capture.dismissFallbackNotice}
                aria-label="Tutup pemberitahuan"
                className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg hover:bg-black/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Split Panels */}
      <CompanionPanels
        companionMode={companionMode}
        segments={segments}
        partialTranscript={capture.partialTranscript}
        partialLang={capture.partialLang}
        showPinyin={capture.showPinyin}
        fontStep={fontStep}
        isDark={isDark}
        isProcessingAI={capture.isProcessingAI}
      />

      {/* Bottom Touch Control Bar */}
      <CompanionControlBar
        companionMode={companionMode}
        onModeChange={(mode) => {
          if (runStatus === "idle") {
            setCompanionMode(mode);
          }
        }}
        runStatus={runStatus}
        recordingSupported={recordingSupported}
        recordingEnabled={recordingEnabled}
        onToggleRecording={() => {
          if (runStatus === "idle" && recordingSupported) {
            setRecordingEnabled((v) => !v);
          }
        }}
        direction={capture.direction}
        onDirectionChange={(d) => void handleDirectionChange(d)}
        showPinyin={capture.showPinyin}
        onTogglePinyin={() => capture.setShowPinyin((v) => !v)}
        micDevices={capture.micDevices}
        selectedDeviceId={capture.selectedDeviceId}
        onSelectDevice={capture.setSelectedDeviceId}
        onRefreshDevices={() => void capture.refreshDevices()}
        vadRmsThreshold={capture.vadRmsThreshold}
        onVadThresholdChange={capture.setVadThreshold}
        isDark={isDark}
        isBusy={isBusy}
        onStart={() => void handleStart()}
        onPause={handlePause}
        onResume={() => void handleResume()}
        onFinish={() => void handleFinish()}
      />

      {/* Summary Modal */}
      <CompanionSummaryModal
        open={summaryData !== null}
        sessionId={session.id}
        sessionStatus={session.status}
        durationMs={summaryData?.durationMs ?? 0}
        newSegmentsCount={summaryData?.newSegmentsCount ?? 0}
        recordingEnabled={recordingEnabled}
        recorderState={recorderState}
        hasLocalBlob={summaryData?.hasLocalBlob ?? false}
        endingSession={endingSession}
        isDark={isDark}
        onDownloadRecording={handleDownloadRecording}
        onEndSession={() => void handleEndSession()}
        onClose={handleCloseSummary}
      />
    </div>
  );
}
