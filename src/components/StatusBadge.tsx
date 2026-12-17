import type {
  GlossaryCategory,
  SessionMode,
  SessionStatus,
  TranslationDirection,
} from "@/db/schema";

export const CATEGORY_META: Record<
  GlossaryCategory,
  { label: string; labelZh: string; badgeClass: string }
> = {
  yiguandao: {
    label: "Yi Guan Dao",
    labelZh: "一貫道",
    badgeClass: "bg-zinc-100 text-zinc-800 ring-1 ring-zinc-200/80",
  },
  buddha_dharma: {
    label: "Buddha Dharma",
    labelZh: "佛法",
    badgeClass: "bg-zinc-100 text-zinc-800 ring-1 ring-zinc-200/80",
  },
  confucianism: {
    label: "Konfusianisme",
    labelZh: "儒家",
    badgeClass: "bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/80",
  },
  construction: {
    label: "Proyek Pembangunan",
    labelZh: "建築工程",
    badgeClass: "bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/80",
  },
  general: {
    label: "Umum",
    labelZh: "一般",
    badgeClass: "bg-zinc-50 text-zinc-600 ring-1 ring-zinc-200/80",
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
    size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]";

  if (status === "live") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full bg-white font-semibold tracking-wide text-zinc-900 ring-1 ring-zinc-200/90 ${sizeClass}`}
      >
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-600" />
        </span>
        LIVE
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-zinc-100 font-medium text-zinc-600 ring-1 ring-zinc-200/80 ${sizeClass}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
      Selesai
    </span>
  );
}

export function ModeBadge({ mode }: { mode: SessionMode }) {
  if (mode === "mimbar") {
    return (
      <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 ring-1 ring-zinc-200/80">
        Mimbar / Ceramah
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 ring-1 ring-zinc-200/80">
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
      <span>{meta.label}</span>
      <span className="font-zh text-zinc-500">{meta.labelZh}</span>
    </span>
  );
}
