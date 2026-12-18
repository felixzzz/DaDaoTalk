import { describe, expect, it } from "vitest";
import { parseSttProvider, toPublicAppConfig } from "../settings";
import { formatSttSummary, type SettingsSummaryInput } from "../settings-display";
import {
  DEFAULT_GEMINI_LIVE_MODEL,
  GEMINI_LIVE_WS_BASE,
  appendGeminiTranscriptionChunk,
  buildGeminiLiveSetupMessage,
  buildGeminiLiveWsUrl,
  normalizeGeminiLiveModelName,
  parseGeminiLivePayload,
  supportsProactiveAudio,
} from "../stt/gemini-live";
import { buildGroqGlossaryPrompt } from "../stt/groq-whisper-stt";

describe("Groq Whisper direction-aware glossary prompt", () => {
  const glossary = [
    {
      termId: "Pandita",
      termZhTw: "點傳師",
      pinyin: "Diǎnchuánshī",
      category: "yiguandao" as const,
      notes: "",
    },
    {
      termId: "Fo Tang",
      termZhTw: "佛堂",
      pinyin: "Fótáng",
      category: "yiguandao" as const,
      notes: "",
    },
  ];

  it("filters glossary terms by translation direction to prevent script bias", () => {
    expect(buildGroqGlossaryPrompt(glossary, 420, "auto")).toBe("");
    expect(buildGroqGlossaryPrompt(glossary, 420, "id-to-zh")).toBe(
      "Pandita, Fo Tang"
    );
    expect(buildGroqGlossaryPrompt(glossary, 420, "zh-to-id")).toBe(
      "點傳師, 佛堂"
    );
    expect(buildGroqGlossaryPrompt(glossary, 420)).toBe(
      "Pandita, 點傳師, Fo Tang, 佛堂"
    );
  });
});

describe("Gemini Live STT helpers", () => {
  it("normalizes model names and builds BidiGenerateContentConstrained URL", () => {
    expect(normalizeGeminiLiveModelName(undefined)).toBe(
      DEFAULT_GEMINI_LIVE_MODEL
    );
    expect(
      normalizeGeminiLiveModelName("models/gemini-3.1-flash-live-preview")
    ).toBe("gemini-3.1-flash-live-preview");

    expect(
      supportsProactiveAudio("gemini-2.5-flash-native-audio-preview-12-2025")
    ).toBe(true);
    expect(supportsProactiveAudio("gemini-3.1-flash-live-preview")).toBe(false);

    expect(buildGeminiLiveWsUrl("auth_tokens/abc+123")).toBe(
      `${GEMINI_LIVE_WS_BASE}?access_token=auth_tokens%2Fabc%2B123`
    );
  });

  it("builds setup payload with silent listener instruction, transcription, compression, and proactivity", () => {
    const setup25 = buildGeminiLiveSetupMessage({
      model: "gemini-2.5-flash-native-audio-preview-12-2025",
      direction: "id-to-zh",
      glossaryHints: ["Pandita", "點傳師"],
    }) as { setup: Record<string, unknown> };

    expect(setup25.setup.model).toBe(
      "models/gemini-2.5-flash-native-audio-preview-12-2025"
    );
    expect(setup25.setup.inputAudioTranscription).toEqual({});
    expect(setup25.setup.contextWindowCompression).toEqual({
      slidingWindow: {},
    });
    expect(setup25.setup.proactivity).toEqual({ proactiveAudio: true });
    expect(
      (
        setup25.setup.generationConfig as {
          responseModalities: string[];
        }
      ).responseModalities
    ).toEqual(["AUDIO"]);

    const sysText = (
      setup25.setup.systemInstruction as { parts: Array<{ text: string }> }
    ).parts[0].text;
    expect(sysText).toContain("Bahasa Indonesia");
    expect(sysText).toContain("Pandita, 點傳師");

    const setup31 = buildGeminiLiveSetupMessage({
      model: "gemini-3.1-flash-live-preview",
      direction: "auto",
    }) as { setup: Record<string, unknown> };
    expect(setup31.setup.proactivity).toBeUndefined();
  });

  it("merges streaming transcription chunks cleanly for Latin, subwords, and CJK", () => {
    let acc = "";
    acc = appendGeminiTranscriptionChunk(acc, " Selamat");
    acc = appendGeminiTranscriptionChunk(acc, " pagi");
    acc = appendGeminiTranscriptionChunk(acc, " semuanya.");
    expect(acc).toBe("Selamat pagi semuanya.");

    expect(appendGeminiTranscriptionChunk("Se", "lamat")).toBe("Selamat");
    expect(appendGeminiTranscriptionChunk("各位 ", "道親")).toBe("各位道親");
  });

  it("parses Gemini Live server payloads", () => {
    expect(parseGeminiLivePayload({ setupComplete: {} })).toEqual({
      setupComplete: true,
      inputTranscriptText: undefined,
      inputTranscriptFinished: false,
      turnComplete: false,
      generationComplete: false,
      interrupted: false,
      goAwayTimeLeft: undefined,
      errorMessage: undefined,
    });

    expect(
      parseGeminiLivePayload({
        serverContent: {
          inputTranscription: { text: "Halo dunia", finished: true },
          turnComplete: true,
        },
        goAway: { timeLeft: "30s" },
      })
    ).toEqual({
      setupComplete: false,
      inputTranscriptText: "Halo dunia",
      inputTranscriptFinished: true,
      turnComplete: true,
      generationComplete: false,
      interrupted: false,
      goAwayTimeLeft: "30s",
      errorMessage: undefined,
    });

    expect(
      parseGeminiLivePayload({
        error: { message: "Invalid auth token" },
      }).errorMessage
    ).toBe("Invalid auth token");
  });

  it("persists gemini_live in settings and formats Studio summary badge", () => {
    expect(parseSttProvider("gemini_live", false, false, false)).toBe(
      "gemini_live"
    );

    const pub = toPublicAppConfig({
      aiProvider: "gemini",
      geminiApiKey: "AIzaSecret1234",
      geminiModel: "gemini-2.5-flash",
      openrouterApiKey: "",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaApiKey: "",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      sttProvider: "gemini_live",
      geminiLiveModel: "gemini-2.5-flash-native-audio-preview-12-2025",
      vadSilenceMs: 900,
      vadMaxChunkMs: 7000,
    });

    expect(pub.sttProvider).toBe("gemini_live");
    expect(pub.geminiLiveModel).toBe(
      "gemini-2.5-flash-native-audio-preview-12-2025"
    );

    const summaryInput: SettingsSummaryInput = {
      aiProvider: "gemini",
      geminiModel: "gemini-2.5-flash",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      hasGeminiKey: true,
      hasOpenrouterKey: false,
      hasNvidiaKey: false,
      sttProvider: "gemini_live",
      geminiLiveModel: "gemini-2.5-flash-native-audio-preview-12-2025",
    };

    expect(formatSttSummary(summaryInput)).toEqual({
      providerLabel: "Gemini Live",
      transportLabel: "WSS",
      modelLabel: "gemini-2.5-flash-native-audio-preview-12-2025",
      badgeText:
        "STT: Gemini Live · gemini-2.5-flash-native-audio-preview-12-2025",
      isReady: true,
      isStreaming: true,
    });

    expect(
      formatSttSummary({ ...summaryInput, hasGeminiKey: false })?.isReady
    ).toBe(false);
  });
});
