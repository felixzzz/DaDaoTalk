"use client";

import type { SegmentData } from "@/hooks/useSessionStream";

export type CompanionMode = "capture" | "follow";

export interface CompanionPanelsProps {
  companionMode: CompanionMode;
  segments: SegmentData[];
  partialTranscript: string;
  partialLang?: string;
  showPinyin: boolean;
  fontStep: number;
  isDark: boolean;
  isProcessingAI: boolean;
}

const FONT_SCALE = [
  {
    source: "text-xl sm:text-2xl",
    partial: "text-lg sm:text-xl",
    heroZh: "text-2xl sm:text-3xl",
    heroId: "text-xl sm:text-2xl",
    pinyin: "text-sm sm:text-base",
    history: "text-sm sm:text-base",
  },
  {
    source: "text-2xl sm:text-3xl",
    partial: "text-xl sm:text-2xl",
    heroZh: "text-3xl sm:text-4xl",
    heroId: "text-2xl sm:text-3xl",
    pinyin: "text-base sm:text-lg",
    history: "text-base sm:text-lg",
  },
  {
    source: "text-2xl sm:text-4xl",
    partial: "text-xl sm:text-3xl",
    heroZh: "text-3xl sm:text-5xl",
    heroId: "text-2xl sm:text-4xl",
    pinyin: "text-lg sm:text-xl",
    history: "text-base sm:text-lg",
  },
  {
    source: "text-3xl sm:text-5xl",
    partial: "text-2xl sm:text-3xl",
    heroZh: "text-4xl sm:text-6xl",
    heroId: "text-3xl sm:text-5xl",
    pinyin: "text-xl sm:text-2xl",
    history: "text-lg sm:text-xl",
  },
  {
    source: "text-4xl sm:text-5xl",
    partial: "text-3xl sm:text-4xl",
    heroZh: "text-5xl sm:text-6xl",
    heroId: "text-4xl sm:text-5xl",
    pinyin: "text-2xl sm:text-3xl",
    history: "text-lg sm:text-2xl",
  },
  {
    source: "text-4xl sm:text-6xl",
    partial: "text-3xl sm:text-5xl",
    heroZh: "text-5xl sm:text-7xl",
    heroId: "text-4xl sm:text-6xl",
    pinyin: "text-2xl sm:text-3xl",
    history: "text-xl sm:text-2xl",
  },
];

function formatLangBadge(lang?: string): string {
  if (!lang) return "";
  const lower = lang.toLowerCase();
  if (lower.startsWith("id")) return "ID";
  if (lower.startsWith("zh")) return "繁中";
  if (lower === "mixed") return "Campur";
  return lang.toUpperCase();
}

function isZhSource(seg: SegmentData): boolean {
  return seg.detectedLang === "zh-TW";
}

function renderHeroTranslation(
  seg: SegmentData,
  showPinyin: boolean,
  scale: (typeof FONT_SCALE)[number],
  isDark: boolean
) {
  const zhClass = `font-zh font-semibold leading-snug tracking-wide ${scale.heroZh} ${
    isDark ? "text-zinc-50" : "text-zinc-950"
  }`;
  const idClass = `font-semibold leading-snug ${scale.heroId} ${
    isDark ? "text-zinc-50" : "text-zinc-950"
  }`;
  const pinyinClass = `mt-2 font-normal tracking-wide ${scale.pinyin} ${
    isDark ? "text-[#e08238]" : "text-[#c96a22]"
  }`;

  if (seg.detectedLang === "id") {
    return (
      <>
        {seg.textZhTw && (
          <p className={zhClass} lang="zh-Hant">
            {seg.textZhTw}
          </p>
        )}
        {showPinyin && seg.pinyin && <p className={pinyinClass}>{seg.pinyin}</p>}
      </>
    );
  }

  if (seg.detectedLang === "zh-TW") {
    return <p className={idClass}>{seg.textId}</p>;
  }

  // "mixed": display both
  return (
    <div className="space-y-3">
      {seg.textZhTw && (
        <div>
          <p className={zhClass} lang="zh-Hant">
            {seg.textZhTw}
          </p>
          {showPinyin && seg.pinyin && (
            <p className={pinyinClass}>{seg.pinyin}</p>
          )}
        </div>
      )}
      {seg.textId && (
        <p
          className={`font-medium leading-snug ${scale.heroId} ${
            isDark ? "text-zinc-200" : "text-zinc-800"
          }`}
        >
          {seg.textId}
        </p>
      )}
    </div>
  );
}

function renderCompactTranslation(
  seg: SegmentData,
  showPinyin: boolean,
  historyClass: string,
  isDark: boolean
) {
  if (seg.detectedLang === "id") {
    return (
      <>
        <p
          className={`font-zh font-medium leading-snug ${historyClass} ${
            isDark ? "text-zinc-200" : "text-zinc-800"
          }`}
          lang="zh-Hant"
        >
          {seg.textZhTw}
        </p>
        {showPinyin && seg.pinyin && (
          <p
            className={`mt-1 text-xs sm:text-sm ${
              isDark ? "text-[#e08238]/85" : "text-[#c96a22]"
            }`}
          >
            {seg.pinyin}
          </p>
        )}
      </>
    );
  }

  if (seg.detectedLang === "zh-TW") {
    return (
      <p
        className={`font-medium leading-snug ${historyClass} ${
          isDark ? "text-zinc-200" : "text-zinc-800"
        }`}
      >
        {seg.textId}
      </p>
    );
  }

  return (
    <div className="space-y-1">
      {seg.textZhTw && (
        <p
          className={`font-zh font-medium leading-snug ${historyClass} ${
            isDark ? "text-zinc-200" : "text-zinc-800"
          }`}
          lang="zh-Hant"
        >
          {seg.textZhTw}
        </p>
      )}
      {showPinyin && seg.pinyin && (
        <p
          className={`text-xs sm:text-sm ${
            isDark ? "text-[#e08238]/85" : "text-[#c96a22]"
          }`}
        >
          {seg.pinyin}
        </p>
      )}
      {seg.textId && (
        <p
          className={`leading-snug ${historyClass} ${
            isDark ? "text-zinc-300" : "text-zinc-700"
          }`}
        >
          {seg.textId}
        </p>
      )}
    </div>
  );
}

export function CompanionPanels({
  companionMode,
  segments,
  partialTranscript,
  partialLang,
  showPinyin,
  fontStep,
  isDark,
  isProcessingAI,
}: CompanionPanelsProps) {
  const scale = FONT_SCALE[fontStep] ?? FONT_SCALE[2];
  const latestSegment =
    segments.length > 0 ? segments[segments.length - 1] : null;
  const previousSix =
    segments.length > 1 ? segments.slice(-7, -1).reverse() : [];

  const panelClass = isDark
    ? "border-white/10 bg-[#121215]/95"
    : "border-zinc-200/90 bg-white";

  const showLivePartial =
    companionMode === "capture" && partialTranscript.trim().length > 0;

  return (
    <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 sm:gap-4 sm:p-4 min-[900px]:grid-cols-2">
      {/* Left Panel: Sumber (Live) */}
      <section
        aria-label="Sumber (Live)"
        className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border p-4 sm:p-6 ${panelClass}`}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-current/10 pb-3">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                showLivePartial
                  ? "bg-emerald-500 animate-pulse"
                  : isDark
                    ? "bg-zinc-600"
                    : "bg-zinc-300"
              }`}
            />
            <h2
              className={`text-xs font-semibold uppercase tracking-widest ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              Sumber (Live)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {isProcessingAI && (
              <span className="rounded-full border border-[#e08238]/30 bg-[#e08238]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#e08238]">
                Menerjemahkan...
              </span>
            )}
            {(showLivePartial ? partialLang : latestSegment?.detectedLang) && (
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  isDark
                    ? "border-white/10 bg-white/5 text-zinc-300"
                    : "border-zinc-200 bg-zinc-100 text-zinc-700"
                }`}
              >
                {formatLangBadge(
                  showLivePartial
                    ? partialLang
                    : latestSegment?.detectedLang
                )}
              </span>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col justify-center gap-4 overflow-y-auto pr-1">
          {showLivePartial && (
            <div
              className={`rounded-2xl border p-4 ${
                isDark
                  ? "border-emerald-500/25 bg-emerald-500/5"
                  : "border-emerald-200 bg-emerald-50/70"
              }`}
            >
              <p
                className={`mb-1.5 text-[11px] font-semibold uppercase tracking-wider ${
                  isDark ? "text-emerald-400" : "text-emerald-700"
                }`}
              >
                Transkrip Berjalan
              </p>
              <p
                className={`font-medium leading-snug ${scale.partial} ${
                  isDark ? "text-zinc-100" : "text-zinc-900"
                }`}
              >
                {partialTranscript}
              </p>
            </div>
          )}

          {latestSegment ? (
            <div className="space-y-2">
              {showLivePartial && (
                <p
                  className={`text-[11px] font-semibold uppercase tracking-wider ${
                    isDark ? "text-zinc-500" : "text-zinc-400"
                  }`}
                >
                  Kalimat Terakhir
                </p>
              )}
              <p
                className={`font-medium leading-snug ${
                  isZhSource(latestSegment) ? "font-zh" : ""
                } ${scale.source} ${
                  isDark ? "text-zinc-100" : "text-zinc-900"
                }`}
                lang={isZhSource(latestSegment) ? "zh-Hant" : undefined}
              >
                {latestSegment.sourceText}
              </p>
            </div>
          ) : (
            !showLivePartial && (
              <div className="py-8 text-center">
                <p
                  className={`text-lg font-medium sm:text-xl ${
                    isDark ? "text-zinc-400" : "text-zinc-500"
                  }`}
                >
                  {companionMode === "capture"
                    ? "Tekan Mulai untuk menangkap suara pembicara..."
                    : "Menunggu segmen live dari Operator..."}
                </p>
                <p
                  className={`font-zh mt-2 text-base sm:text-lg ${
                    isDark ? "text-zinc-500" : "text-zinc-400"
                  }`}
                  lang="zh-Hant"
                >
                  等待講者發言中⋯
                </p>
              </div>
            )
          )}
        </div>
      </section>

      {/* Right Panel: Saran Terjemahan */}
      <section
        aria-label="Saran Terjemahan"
        className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border p-4 sm:p-6 ${panelClass}`}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-current/10 pb-3">
          <h2
            className={`text-xs font-semibold uppercase tracking-widest ${
              isDark ? "text-[#e08238]" : "text-[#c96a22]"
            }`}
          >
            Saran Terjemahan
          </h2>
          {latestSegment && (
            <span
              className={`font-mono-code text-xs tabular-nums ${
                isDark ? "text-zinc-500" : "text-zinc-400"
              }`}
            >
              #{latestSegment.seq}
            </span>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
          {latestSegment ? (
            <>
              {/* Hero Translation */}
              <div
                className={`shrink-0 rounded-2xl border border-l-4 p-4 sm:p-5 ${
                  isDark
                    ? "border-white/10 border-l-[#e08238] bg-[#0a0a0c]/75"
                    : "border-zinc-200 border-l-[#c96a22] bg-[#f6f6f3]"
                }`}
              >
                {renderHeroTranslation(latestSegment, showPinyin, scale, isDark)}
              </div>

              {/* Previous 6 Segments */}
              {previousSix.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <p
                    className={`text-[11px] font-semibold uppercase tracking-wider ${
                      isDark ? "text-zinc-500" : "text-zinc-400"
                    }`}
                  >
                    Riwayat Sebelumnya ({previousSix.length})
                  </p>
                  <div className="space-y-2">
                    {previousSix.map((seg) => (
                      <div
                        key={seg.id}
                        className={`rounded-xl border px-3.5 py-2.5 ${
                          isDark
                            ? "border-white/8 bg-white/[0.02] opacity-80"
                            : "border-zinc-200/80 bg-zinc-50/70 opacity-90"
                        }`}
                      >
                        {renderCompactTranslation(
                          seg,
                          showPinyin,
                          scale.history,
                          isDark
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center py-8 text-center">
              <p
                className={`text-base sm:text-lg ${
                  isDark ? "text-zinc-500" : "text-zinc-400"
                }`}
              >
                Terjemahan akan tampil di sini secara otomatis.
              </p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
