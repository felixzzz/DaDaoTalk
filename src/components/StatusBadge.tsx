import type {
  GlossaryCategory,
  SessionMode,
  SessionStatus,
  TranslationDirection,
} from "@/db/schema";

export const CATEGORY_META: Record<
  GlossaryCategory,
  { label: string; labelZh: string; badgeClass: string; dotClass: string }
> = {
  yiguandao: {
    label: "Yi Guan Dao",
    labelZh: "一貫道",
    badgeClass:
      "bg-amber-500/10 text-amber-800 ring-1 ring-amber-500/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/25",
    dotClass: "bg-[#c96a22] dark:bg-[#e08238]",
  },
  buddha_dharma: {
    label: "Buddha Dharma",
    labelZh: "佛法",
    badgeClass:
      "bg-emerald-500/10 text-emerald-800 ring-1 ring-emerald-500/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/25",
    dotClass: "bg-emerald-500",
  },
  confucianism: {
    label: "Konfusianisme",
    labelZh: "儒家",
    badgeClass:
      "bg-sky-500/10 text-sky-800 ring-1 ring-sky-500/20 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/25",
    dotClass: "bg-sky-500",
  },
  construction: {
    label: "Proyek Pembangunan",
    labelZh: "建築工程",
    badgeClass:
      "bg-violet-500/10 text-violet-800 ring-1 ring-violet-500/20 dark:bg-violet-400/10 dark:text-violet-300 dark:ring-violet-400/25",
    dotClass: "bg-violet-500",
  },
  general: {
    label: "Umum",
    labelZh: "一般",
    badgeClass:
      "bg-zinc-500/10 text-zinc-700 ring-1 ring-zinc-500/15 dark:bg-zinc-400/10 dark:text-zinc-300 dark:ring-zinc-400/20",
    dotClass: "bg-zinc-400",
  },
};

export const DIRECTION_LABELS: Record<TranslationDirection, string> = {
  auto: "Otomatis (ID ↔ 繁體中文)",
  "id-to-zh": "Indonesia → 繁體中文",
  "zh-to-id": "繁體中文 → Indonesia",
};

interface StatusBadgeProps {
  status: SessionStatus;
  size?: "sm" | "md";
}

export function StatusBadge({ status, size = "sm" }: StatusBadgeProps) {
  const sizeClass =
    size === "md" ? "px-2.5 py-1 text-xs" : "px-2.5 py-0.5 text-[11px]";

  if (status === "live") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 font-semibold tracking-wider text-emerald-700 ring-1 ring-emerald-500/25 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/25 ${sizeClass}`}
      >
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
        </span>
        LIVE
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-zinc-500/10 font-medium text-zinc-600 ring-1 ring-zinc-500/15 dark:bg-zinc-400/10 dark:text-zinc-400 dark:ring-zinc-400/15 ${sizeClass}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 dark:bg-zinc-500" />
      Selesai
    </span>
  );
}

export function ModeBadge({ mode }: { mode: SessionMode }) {
  if (mode === "mimbar") {
    return (
      <span className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 ring-1 ring-[var(--border-subtle)] dark:text-zinc-300">
        Mimbar / Ceramah
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 ring-1 ring-[var(--border-subtle)] dark:text-zinc-300">
      Meeting Online
    </span>
  );
}

export function CategoryBadge({ category }: { category: GlossaryCategory }) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.general;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      <span>{meta.label}</span>
      <span className="font-zh opacity-70">{meta.labelZh}</span>
    </span>
  );
}
