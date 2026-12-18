import { afterEach, describe, expect, it, vi } from "vitest";
import { pickBestVoice, selectSegmentSpeechPayload } from "../audio/room-tts";
import {
  TranscriptCoalescer,
  joinTranscriptFragments,
} from "../audio/transcript-coalescer";
import { parseSttProvider, toPublicAppConfig } from "../settings";
import {
  formatSttSummary,
  formatTranslationSummary,
  type SettingsSummaryInput,
} from "../settings-display";
import {
  GROQ_MODELS_URL,
  GROQ_TRANSCRIPTIONS_URL,
  GroqWhisperSttProvider,
  buildGroqGlossaryPrompt,
  isLikelyWhisperHallucination,
  mapDirectionToGroqLanguage,
  mapGroqLanguageCode,
} from "../stt/groq-whisper-stt";

describe("Groq Whisper STT helpers & provider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("builds bounded, deduplicated glossary prompt and maps languages", () => {
    const prompt = buildGroqGlossaryPrompt(
      [
        {
          termId: "Pandita",
          termZhTw: "點傳師",
          pinyin: "Diǎnchuánshī",
          category: "yiguandao",
          notes: "",
        },
        {
          termId: "pandita", // duplicate
          termZhTw: "點傳師",
          pinyin: "",
          category: "yiguandao",
          notes: "",
        },
        {
          termId: "Fo Tang",
          termZhTw: "佛堂",
          pinyin: "Fótáng",
          category: "yiguandao",
          notes: "",
        },
      ],
      60
    );

    expect(prompt).toBe("Pandita, 點傳師, Fo Tang, 佛堂");
    expect(mapDirectionToGroqLanguage("id-to-zh")).toBe("id");
    expect(mapDirectionToGroqLanguage("zh-to-id")).toBe("zh");
    expect(mapDirectionToGroqLanguage("auto")).toBeUndefined();

    expect(mapGroqLanguageCode("chinese")).toBe("zh-TW");
    expect(mapGroqLanguageCode("zh-TW")).toBe("zh-TW");
    expect(mapGroqLanguageCode("mandarin")).toBe("zh-TW");
    expect(mapGroqLanguageCode("indonesian")).toBe("id");
  });

  it("filters empty, punctuation-only, and high no_speech_prob hallucinations", () => {
    expect(isLikelyWhisperHallucination("")).toBe(true);
    expect(isLikelyWhisperHallucination("...")).toBe(true);
    expect(
      isLikelyWhisperHallucination("Terima kasih", [{ no_speech_prob: 0.92 }])
    ).toBe(true);
    expect(
      isLikelyWhisperHallucination("Selamat pagi", [{ no_speech_prob: 0.12 }])
    ).toBe(false);
  });

  it("transcribes audio via Groq transcriptions endpoint with glossary prompt", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          text: "Selamat pagi para Pandita",
          language: "indonesian",
          segments: [{ no_speech_prob: 0.05 }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const groq = new GroqWhisperSttProvider({
      apiKey: "gsk_test_1234",
      model: "whisper-large-v3-turbo",
    });

    const result = await groq.transcribe({
      audioBase64: Buffer.from("RIFFtest").toString("base64"),
      mimeType: "audio/wav",
      direction: "id-to-zh",
      glossary: [
        {
          termId: "Pandita",
          termZhTw: "點傳師",
          pinyin: "",
          category: "yiguandao",
          notes: "",
        },
      ],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(GROQ_TRANSCRIPTIONS_URL);
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer gsk_test_1234"
    );
    expect(result).toEqual({
      isSpeech: true,
      text: "Selamat pagi para Pandita",
      languageCode: "indonesian",
      detectedLang: "id",
    });
  });

  it("tests connection via read-only Groq models endpoint", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const groq = new GroqWhisperSttProvider({
      apiKey: "gsk_test_9999",
      model: "whisper-large-v3-turbo",
    });
    const res = await groq.testConnection();

    expect(fetchMock).toHaveBeenCalledWith(
      GROQ_MODELS_URL,
      expect.objectContaining({
        method: "GET",
      })
    );
    expect(res.ok).toBe(true);
    expect(res.provider).toBe("groq_whisper");
    expect(res.message).toContain("whisper-large-v3-turbo");
  });
});

describe("TranscriptCoalescer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("joins CJK without extra spaces and Latin words with a space", () => {
    expect(joinTranscriptFragments("各位道親", "大家好")).toBe("各位道親大家好");
    expect(joinTranscriptFragments("Selamat pagi", "semuanya")).toBe(
      "Selamat pagi semuanya"
    );
  });

  it("merges rapid short fragments and flushes after maxWaitMs", () => {
    vi.useFakeTimers();
    const flushed: string[] = [];

    const coalescer = new TranscriptCoalescer({
      minChars: 45,
      minWords: 6,
      maxWaitMs: 1200,
      onFlush: (item) => flushed.push(item.text),
    });

    coalescer.push({
      text: "Baik,",
      audioChannel: "mic",
      sttSource: "elevenlabs_wss",
    });
    coalescer.push({
      text: "kita lanjut sekarang",
      audioChannel: "mic",
      sttSource: "elevenlabs_wss",
    });

    expect(flushed).toHaveLength(0);
    vi.advanceTimersByTime(1250);
    expect(flushed).toEqual(["Baik, kita lanjut sekarang"]);
  });

  it("flushes immediately on speaker or channel change and on long sentence", () => {
    const flushed: Array<{ text: string; speakerHint?: string }> = [];
    const coalescer = new TranscriptCoalescer({
      minChars: 45,
      minWords: 6,
      maxWaitMs: 1200,
      onFlush: (item) =>
        flushed.push({ text: item.text, speakerHint: item.speakerHint }),
    });

    coalescer.push({
      text: "Halo semua",
      speakerHint: "spk_1",
      audioChannel: "mic",
      sttSource: "elevenlabs_wss",
    });
    coalescer.push({
      text: "Ini pembicara kedua yang berbicara cukup panjang sekarang.",
      speakerHint: "spk_2",
      audioChannel: "mic",
      sttSource: "elevenlabs_wss",
    });

    expect(flushed).toEqual([
      { text: "Halo semua", speakerHint: "spk_1" },
      {
        text: "Ini pembicara kedua yang berbicara cukup panjang sekarang.",
        speakerHint: "spk_2",
      },
    ]);
  });
});

describe("Room Live TTS helpers & Groq settings", () => {
  it("selects speech payload and prefers zh-TW / id-ID voices", () => {
    expect(
      selectSegmentSpeechPayload(
        { textId: "Selamat pagi", textZhTw: "早安" },
        "id"
      )
    ).toEqual({ text: "Selamat pagi", bcp47: "id-ID" });

    expect(
      selectSegmentSpeechPayload(
        { textId: "Selamat pagi", textZhTw: "早安" },
        "zh"
      )
    ).toEqual({ text: "早安", bcp47: "zh-TW" });

    const voices = [
      { lang: "zh-CN", name: "Tingting" },
      { lang: "zh-TW", name: "Meijia" },
      { lang: "ms-MY", name: "Amira" },
      { lang: "id-ID", name: "Damayanti" },
    ];
    expect(pickBestVoice(voices, "zh")?.name).toBe("Meijia");
    expect(pickBestVoice(voices, "id")?.name).toBe("Damayanti");
  });

  it("parses groq_whisper and masks groqApiKey in toPublicAppConfig", () => {
    expect(parseSttProvider("groq_whisper", false, false, false)).toBe(
      "groq_whisper"
    );
    expect(parseSttProvider(undefined, false, false, true)).toBe(
      "groq_whisper"
    );

    const pub = toPublicAppConfig({
      aiProvider: "gemini",
      geminiApiKey: "AIzaTest1234",
      geminiModel: "gemini-2.5-flash",
      openrouterApiKey: "",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaApiKey: "",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      sttProvider: "groq_whisper",
      groqApiKey: "gsk_secret_value_8899",
      groqModel: "whisper-large-v3-turbo",
      vadSilenceMs: 900,
      vadMaxChunkMs: 7000,
    });

    expect(pub.sttProvider).toBe("groq_whisper");
    expect(pub.groqModel).toBe("whisper-large-v3-turbo");
    expect(pub.hasGroqKey).toBe(true);
    expect(pub.groqKeyPreview).toBe("gsk_••••8899");
  });
});

describe("Settings display summaries (STT + Translation)", () => {
  const baseSettings: SettingsSummaryInput = {
    aiProvider: "gemini",
    geminiModel: "gemini-2.5-flash",
    openrouterModel: "google/gemini-2.5-flash",
    nvidiaModel: "meta/llama-3.3-70b-instruct",
    hasGeminiKey: true,
    hasOpenrouterKey: false,
    hasNvidiaKey: true,
    sttProvider: "groq_whisper",
    elevenlabsModel: "scribe_v3",
    elevenlabsRealtimeModel: "scribe_v3_live",
    hasElevenlabsKey: true,
    googleCloudModel: "chirp_2",
    hasGoogleCredentials: true,
    groqModel: "whisper-large-v3-turbo",
    hasGroqKey: true,
  };

  it("returns null when settings is null", () => {
    expect(formatSttSummary(null)).toBeNull();
    expect(formatTranslationSummary(null)).toBeNull();
  });

  it("formats all 3 translation AI providers and readiness flags", () => {
    expect(formatTranslationSummary(baseSettings)).toEqual({
      providerLabel: "Gemini",
      modelLabel: "gemini-2.5-flash",
      badgeText: "Terjemahan: Gemini · gemini-2.5-flash",
      isReady: true,
    });

    expect(
      formatTranslationSummary({ ...baseSettings, aiProvider: "openrouter" })
    ).toEqual({
      providerLabel: "OpenRouter",
      modelLabel: "google/gemini-2.5-flash",
      badgeText: "Terjemahan: OpenRouter · google/gemini-2.5-flash",
      isReady: false,
    });

    expect(
      formatTranslationSummary({ ...baseSettings, aiProvider: "nvidia" })
    ).toEqual({
      providerLabel: "NVIDIA NIM",
      modelLabel: "meta/llama-3.3-70b-instruct",
      badgeText: "Terjemahan: NVIDIA NIM · meta/llama-3.3-70b-instruct",
      isReady: true,
    });
  });

  it("formats all 6 STT modes including ai_provider and streaming/readiness flags", () => {
    expect(formatSttSummary(baseSettings)).toEqual({
      providerLabel: "Groq Whisper",
      transportLabel: "HTTP",
      modelLabel: "whisper-large-v3-turbo",
      badgeText: "STT: Groq Whisper · whisper-large-v3-turbo",
      isReady: true,
      isStreaming: false,
    });

    expect(
      formatSttSummary({
        ...baseSettings,
        sttProvider: "elevenlabs",
        hasElevenlabsKey: false,
      })
    ).toEqual({
      providerLabel: "ElevenLabs",
      transportLabel: "HTTP",
      modelLabel: "scribe_v3",
      badgeText: "STT: ElevenLabs HTTP · scribe_v3",
      isReady: false,
      isStreaming: false,
    });

    expect(
      formatSttSummary({ ...baseSettings, sttProvider: "elevenlabs_wss" })
    ).toEqual({
      providerLabel: "ElevenLabs",
      transportLabel: "WSS",
      modelLabel: "scribe_v3_live",
      badgeText: "STT: ElevenLabs WSS · scribe_v3_live",
      isReady: true,
      isStreaming: true,
    });

    expect(
      formatSttSummary({
        ...baseSettings,
        sttProvider: "google_chirp_http",
        hasGoogleCredentials: false,
      })
    ).toEqual({
      providerLabel: "Google Chirp",
      transportLabel: "REST",
      modelLabel: "chirp_2",
      badgeText: "STT: Google Chirp REST · chirp_2",
      isReady: false,
      isStreaming: false,
    });

    expect(
      formatSttSummary({ ...baseSettings, sttProvider: "google_chirp_grpc" })
    ).toEqual({
      providerLabel: "Google Chirp",
      transportLabel: "gRPC",
      modelLabel: "chirp_2",
      badgeText: "STT: Google Chirp gRPC · chirp_2",
      isReady: true,
      isStreaming: true,
    });

    expect(
      formatSttSummary({
        ...baseSettings,
        sttProvider: "ai_provider",
        aiProvider: "openrouter",
      })
    ).toEqual({
      providerLabel: "AI Langsung",
      transportLabel: "Multimodal",
      modelLabel: "google/gemini-2.5-flash",
      badgeText: "STT: AI Langsung · google/gemini-2.5-flash",
      isReady: false,
      isStreaming: false,
    });
  });
});
