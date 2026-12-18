import type {
  AudioChannelHint,
  SpeakerColor,
  SpeakerProfile,
} from "@/db/schema";

export const SPEAKER_COLORS: SpeakerColor[] = [
  "amber",
  "sky",
  "emerald",
  "violet",
  "rose",
  "teal",
  "orange",
  "indigo",
];

export interface SpeakerColorStyle {
  pill: string;
  dot: string;
  border: string;
}

const LIGHT_COLOR_MAP: Record<SpeakerColor, SpeakerColorStyle> = {
  amber: {
    pill: "bg-amber-50 text-amber-800 border-amber-200/90",
    dot: "bg-amber-500",
    border: "border-amber-300",
  },
  sky: {
    pill: "bg-sky-50 text-sky-800 border-sky-200/90",
    dot: "bg-sky-500",
    border: "border-sky-300",
  },
  emerald: {
    pill: "bg-emerald-50 text-emerald-800 border-emerald-200/90",
    dot: "bg-emerald-500",
    border: "border-emerald-300",
  },
  violet: {
    pill: "bg-violet-50 text-violet-800 border-violet-200/90",
    dot: "bg-violet-500",
    border: "border-violet-300",
  },
  rose: {
    pill: "bg-rose-50 text-rose-800 border-rose-200/90",
    dot: "bg-rose-500",
    border: "border-rose-300",
  },
  teal: {
    pill: "bg-teal-50 text-teal-800 border-teal-200/90",
    dot: "bg-teal-500",
    border: "border-teal-300",
  },
  orange: {
    pill: "bg-orange-50 text-orange-800 border-orange-200/90",
    dot: "bg-orange-500",
    border: "border-orange-300",
  },
  indigo: {
    pill: "bg-indigo-50 text-indigo-800 border-indigo-200/90",
    dot: "bg-indigo-500",
    border: "border-indigo-300",
  },
};

const DARK_COLOR_MAP: Record<SpeakerColor, SpeakerColorStyle> = {
  amber: {
    pill: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    dot: "bg-amber-400",
    border: "border-amber-500/40",
  },
  sky: {
    pill: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    dot: "bg-sky-400",
    border: "border-sky-500/40",
  },
  emerald: {
    pill: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    dot: "bg-emerald-400",
    border: "border-emerald-500/40",
  },
  violet: {
    pill: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    dot: "bg-violet-400",
    border: "border-violet-500/40",
  },
  rose: {
    pill: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    dot: "bg-rose-400",
    border: "border-rose-500/40",
  },
  teal: {
    pill: "bg-teal-500/15 text-teal-300 border-teal-500/30",
    dot: "bg-teal-400",
    border: "border-teal-500/40",
  },
  orange: {
    pill: "bg-orange-500/15 text-orange-300 border-orange-500/30",
    dot: "bg-orange-400",
    border: "border-orange-500/40",
  },
  indigo: {
    pill: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
    dot: "bg-indigo-400",
    border: "border-indigo-500/40",
  },
};

export function getSpeakerColorClasses(
  color: string | undefined,
  dark = false
): SpeakerColorStyle {
  const key = (
    SPEAKER_COLORS.includes(color as SpeakerColor) ? color : "amber"
  ) as SpeakerColor;
  return dark ? DARK_COLOR_MAP[key] : LIGHT_COLOR_MAP[key];
}

export function pickNextSpeakerColor(existing: SpeakerProfile[]): SpeakerColor {
  const used = new Set(existing.map((s) => s.color));
  for (const color of SPEAKER_COLORS) {
    if (!used.has(color)) return color;
  }
  return SPEAKER_COLORS[existing.length % SPEAKER_COLORS.length];
}

export function getSpeakerColorById(
  speakers: SpeakerProfile[] | undefined,
  speakerId: string | undefined
): SpeakerColor {
  if (speakers && speakerId) {
    const found = speakers.find((s) => s.id === speakerId);
    if (found) return found.color;
  }
  // Deterministic fallback color from speakerId suffix number
  if (speakerId) {
    const match = speakerId.match(/(\d+)$/);
    if (match) {
      const idx = Math.max(0, Number.parseInt(match[1], 10) - 1);
      return SPEAKER_COLORS[idx % SPEAKER_COLORS.length];
    }
  }
  return "amber";
}

function normalizeSpeakerId(rawId: string, existingCount: number): string {
  const cleaned = rawId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
  if (cleaned) return cleaned;
  return `spk_${existingCount + 1}`;
}

export function mergeDetectedSpeaker(
  existing: SpeakerProfile[],
  detected: {
    speakerId: string;
    speakerLabel: string;
    voiceHint: string;
    channel?: AudioChannelHint;
  }
): { speaker: SpeakerProfile; speakers: SpeakerProfile[]; changed: boolean } {
  const cleanId = detected.speakerId.trim();
  const cleanLabel = detected.speakerLabel.trim();
  const cleanHint = detected.voiceHint.trim();

  // 1. Match by exact ID
  const byIdIndex = cleanId
    ? existing.findIndex((s) => s.id.toLowerCase() === cleanId.toLowerCase())
    : -1;

  if (byIdIndex >= 0) {
    const current = existing[byIdIndex];
    const shouldUpdateHint = !current.voiceHint && Boolean(cleanHint);
    const shouldUpdateChannel =
      (!current.channel || current.channel === "unknown") &&
      Boolean(detected.channel && detected.channel !== "unknown");

    if (!shouldUpdateHint && !shouldUpdateChannel) {
      return { speaker: current, speakers: existing, changed: false };
    }

    const updated: SpeakerProfile = {
      ...current,
      voiceHint: shouldUpdateHint ? cleanHint : current.voiceHint,
      channel: shouldUpdateChannel ? detected.channel : current.channel,
    };
    const nextList = existing.map((s, idx) =>
      idx === byIdIndex ? updated : s
    );
    return { speaker: updated, speakers: nextList, changed: true };
  }

  // 2. Match by case-insensitive label
  const byLabelIndex = cleanLabel
    ? existing.findIndex(
        (s) => s.label.trim().toLowerCase() === cleanLabel.toLowerCase()
      )
    : -1;

  if (byLabelIndex >= 0) {
    const current = existing[byLabelIndex];
    const shouldUpdateHint = !current.voiceHint && Boolean(cleanHint);
    const shouldUpdateChannel =
      (!current.channel || current.channel === "unknown") &&
      Boolean(detected.channel && detected.channel !== "unknown");

    if (!shouldUpdateHint && !shouldUpdateChannel) {
      return { speaker: current, speakers: existing, changed: false };
    }

    const updated: SpeakerProfile = {
      ...current,
      voiceHint: shouldUpdateHint ? cleanHint : current.voiceHint,
      channel: shouldUpdateChannel ? detected.channel : current.channel,
    };
    const nextList = existing.map((s, idx) =>
      idx === byLabelIndex ? updated : s
    );
    return { speaker: updated, speakers: nextList, changed: true };
  }

  // 3. Create new speaker profile
  const nextNumber = existing.length + 1;
  let candidateId = normalizeSpeakerId(cleanId, existing.length);
  while (existing.some((s) => s.id === candidateId)) {
    candidateId = `spk_${nextNumber}_${Math.random().toString(36).slice(2, 5)}`;
  }

  const newSpeaker: SpeakerProfile = {
    id: candidateId,
    label: cleanLabel || `Pembicara ${nextNumber}`,
    color: pickNextSpeakerColor(existing),
    voiceHint: cleanHint,
    channel:
      detected.channel && detected.channel !== "unknown"
        ? detected.channel
        : undefined,
  };

  return {
    speaker: newSpeaker,
    speakers: [...existing, newSpeaker],
    changed: true,
  };
}
