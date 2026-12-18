export type RoomTtsLang = "id" | "zh";

export interface MinimalVoice {
  lang: string;
  name: string;
  default?: boolean;
}

export function selectSegmentSpeechPayload(
  segment: { textId?: string; textZhTw?: string },
  lang: RoomTtsLang
): { text: string; bcp47: "id-ID" | "zh-TW" } | null {
  if (lang === "zh") {
    const text = (segment.textZhTw ?? "").trim();
    return text ? { text, bcp47: "zh-TW" } : null;
  }
  const text = (segment.textId ?? "").trim();
  return text ? { text, bcp47: "id-ID" } : null;
}

export function pickBestVoice<T extends MinimalVoice>(
  voices: T[],
  lang: RoomTtsLang
): T | null {
  if (!voices || voices.length === 0) return null;

  const normalized = voices.map((v) => ({
    voice: v,
    tag: (v.lang || "").trim().toLowerCase().replace(/_/g, "-"),
  }));

  if (lang === "zh") {
    return (
      normalized.find((x) => x.tag === "zh-tw")?.voice ??
      normalized.find((x) => x.tag === "zh-hk")?.voice ??
      normalized.find((x) => x.tag.startsWith("zh"))?.voice ??
      null
    );
  }

  return (
    normalized.find((x) => x.tag === "id-id")?.voice ??
    normalized.find((x) => x.tag === "id")?.voice ??
    normalized.find((x) => x.tag.startsWith("id"))?.voice ??
    normalized.find((x) => x.tag === "ms-my" || x.tag === "ms")?.voice ??
    null
  );
}
