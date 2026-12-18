import type { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { describe, expect, it, vi } from "vitest";
import { buildTranscribeTranslatePrompt } from "../ai/prompts";
import type { GlossaryItemForPrompt } from "../ai/types";
import {
  encodePcm16kMonoBytes,
  uint8ArrayToBase64,
} from "../audio/wav-encoder";
import { parseSttProvider, toPublicAppConfig } from "../settings";
import {
  ELEVENLABS_REALTIME_MODEL,
  buildRealtimeScribeWsUrl,
} from "../stt/elevenlabs-realtime";
import {
  ElevenLabsSttProvider,
  MAX_REALTIME_KEYTERMS_TOTAL_CHARS,
  buildElevenLabsKeyterms,
  extractDominantSpeakerId,
  hasSpokenWords,
  mapDirectionToLanguageHint,
  mapElevenLabsLanguageCode,
  mimeTypeToFilename,
} from "../stt/elevenlabs-stt";

function makeGlossary(count: number): GlossaryItemForPrompt[] {
  return Array.from({ length: count }, (_, idx) => ({
    termId: `Istilah_${idx + 1}`,
    termZhTw: `術語_${idx + 1}`,
    pinyin: "",
    category: "general",
    notes: "",
  }));
}

describe("ElevenLabs STT helpers", () => {
  it("extracts keyterms, deduplicates, filters invalid lengths/chars, and caps at 100", () => {
    const glossary: GlossaryItemForPrompt[] = [
      {
        termId: "Pandita",
        termZhTw: "點傳師",
        pinyin: "Diǎnchuánshī",
        category: "yiguandao",
        notes: "",
      },
      {
        termId: "pandita", // duplicate case-insensitive
        termZhTw: "點傳師",
        pinyin: "",
        category: "yiguandao",
        notes: "",
      },
      {
        termId: "Istilah yang memiliki lebih dari lima kata",
        termZhTw: "太長的詞彙超過五十個字元測試測試測試測試測試測試測試測試測試測試測試測試測試測試測試測試測試測試測試",
        pinyin: "",
        category: "general",
        notes: "",
      },
      {
        termId: "Invalid [bracket]",
        termZhTw: "Tag <xml>",
        pinyin: "",
        category: "general",
        notes: "",
      },
      ...makeGlossary(60),
    ];

    const keyterms = buildElevenLabsKeyterms(glossary);

    expect(keyterms).toContain("Pandita");
    expect(keyterms).toContain("點傳師");
    expect(keyterms.filter((t) => t.toLowerCase() === "pandita")).toHaveLength(1);
    expect(keyterms).not.toContain("Istilah yang memiliki lebih dari lima kata");
    expect(keyterms).not.toContain("Invalid [bracket]");
    expect(keyterms).not.toContain("Tag <xml>");
    expect(keyterms.length).toBe(100);
  });

  it("maps translation directions to ElevenLabs language hints", () => {
    expect(mapDirectionToLanguageHint("id-to-zh")).toEqual({
      languageCode: "ind",
      secondaryLanguageCodes: ["zho", "eng"],
    });
    expect(mapDirectionToLanguageHint("zh-to-id")).toEqual({
      languageCode: "zho",
      secondaryLanguageCodes: ["ind", "eng"],
    });
    expect(mapDirectionToLanguageHint("auto")).toEqual({});
  });

  it("maps ElevenLabs language codes to DetectedLanguage", () => {
    expect(mapElevenLabsLanguageCode("zho")).toBe("zh-TW");
    expect(mapElevenLabsLanguageCode("zh")).toBe("zh-TW");
    expect(mapElevenLabsLanguageCode("zh-TW")).toBe("zh-TW");
    expect(mapElevenLabsLanguageCode("cmn")).toBe("zh-TW");
    expect(mapElevenLabsLanguageCode("yue")).toBe("zh-TW");
    expect(mapElevenLabsLanguageCode("ind")).toBe("id");
    expect(mapElevenLabsLanguageCode("eng")).toBe("id");
    expect(mapElevenLabsLanguageCode(undefined)).toBe("id");
  });

  it("detects spoken words vs audio events and extracts dominant speakerId", () => {
    expect(
      hasSpokenWords("(laughter)", [
        { type: "audio_event", text: "(laughter)" },
      ])
    ).toBe(false);

    expect(
      hasSpokenWords("Selamat pagi", [
        { type: "word", text: "Selamat" },
        { type: "spacing", text: " " },
        { type: "word", text: "pagi" },
      ])
    ).toBe(true);

    expect(hasSpokenWords("   ", [])).toBe(false);
    expect(hasSpokenWords("Halo", [])).toBe(true);

    expect(
      extractDominantSpeakerId([
        { type: "word", speakerId: "speaker_0" },
        { type: "word", speakerId: "speaker_1" },
        { type: "word", speakerId: "speaker_1" },
        { type: "audio_event", speakerId: "speaker_0" },
      ])
    ).toBe("speaker_1");
  });

  it("maps audio MIME types to clean filenames", () => {
    expect(mimeTypeToFilename("audio/wav")).toBe("chunk.wav");
    expect(mimeTypeToFilename("audio/webm;codecs=opus")).toBe("chunk.webm");
    expect(mimeTypeToFilename("audio/mpeg")).toBe("chunk.mp3");
    expect(mimeTypeToFilename(undefined)).toBe("chunk.wav");
  });
});

describe("ElevenLabsSttProvider", () => {
  it("transcribes speech with scribe_v3, keyterms, and diarization", async () => {
    const convertMock = vi.fn().mockResolvedValue({
      languageCode: "zho",
      languageProbability: 0.96,
      text: "各位道親大家好",
      words: [
        { text: "各位", start: 0.0, end: 0.3, type: "word", speakerId: "speaker_2", logprob: -0.1 },
        { text: "道親", start: 0.3, end: 0.6, type: "word", speakerId: "speaker_2", logprob: -0.1 },
      ],
    });

    const mockClient = {
      speechToText: { convert: convertMock },
      user: { get: vi.fn() },
    } as unknown as ElevenLabsClient;

    const stt = new ElevenLabsSttProvider({
      client: mockClient,
      model: "scribe_v3",
    });

    const res = await stt.transcribe({
      audioBase64: Buffer.from("RIFFtest").toString("base64"),
      mimeType: "audio/wav",
      direction: "zh-to-id",
      glossary: [
        {
          termId: "Dao Qin",
          termZhTw: "道親",
          pinyin: "Dàoqīn",
          category: "yiguandao",
          notes: "",
        },
      ],
      diarize: true,
    });

    expect(convertMock).toHaveBeenCalledTimes(1);
    const [requestArg] = convertMock.mock.calls[0];
    expect(requestArg.modelId).toBe("scribe_v3");
    expect(requestArg.diarize).toBe(true);
    expect(requestArg.noVerbatim).toBe(true);
    expect(requestArg.tagAudioEvents).toBe(false);
    expect(requestArg.languageCode).toBe("zho");
    expect(requestArg.secondaryLanguageCodes).toEqual(["ind", "eng"]);
    expect(requestArg.keyterms).toEqual(["Dao Qin", "道親"]);

    expect(res.isSpeech).toBe(true);
    expect(res.text).toBe("各位道親大家好");
    expect(res.detectedLang).toBe("zh-TW");
    expect(res.speakerId).toBe("speaker_2");
  });

  it("marks empty or non-speech segments as isSpeech=false", async () => {
    const convertMock = vi.fn().mockResolvedValue({
      languageCode: "eng",
      languageProbability: 0.5,
      text: " ",
      words: [{ text: "(applause)", type: "audio_event", logprob: -0.4 }],
    });

    const mockClient = {
      speechToText: { convert: convertMock },
      user: { get: vi.fn() },
    } as unknown as ElevenLabsClient;

    const stt = new ElevenLabsSttProvider({ client: mockClient });
    const res = await stt.transcribe({
      audioBase64: Buffer.from("RIFFtest").toString("base64"),
      direction: "auto",
      glossary: [],
    });

    expect(res.isSpeech).toBe(false);
    expect(res.text).toBe("");
    expect(res.speakerId).toBeUndefined();
  });

  it("tests connection using injected client without consuming speech credits", async () => {
    const userGetMock = vi.fn().mockResolvedValue({
      subscription: { tier: "creator" },
    });
    const mockClient = {
      speechToText: { convert: vi.fn() },
      user: { get: userGetMock },
    } as unknown as ElevenLabsClient;

    const stt = new ElevenLabsSttProvider({ client: mockClient });
    const result = await stt.testConnection();

    expect(userGetMock).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);
    expect(result.provider).toBe("elevenlabs");
    expect(result.message).toContain("creator");
  });
});

describe("Prompt & settings integration for ElevenLabs STT", () => {
  it("builds STT transcript prompt section when sttTranscript is provided", () => {
    const prompt = buildTranscribeTranslatePrompt({
      sttTranscript: "Selamat pagi para Pandita",
      sttDetectedLang: "ind",
      sttSpeakerHint: "speaker_0",
      direction: "id-to-zh",
      mode: "mimbar",
      glossary: [
        {
          termId: "Pandita",
          termZhTw: "點傳師",
          pinyin: "Diǎnchuánshī",
          category: "yiguandao",
          notes: "",
        },
      ],
      recentSegments: [],
    });

    expect(prompt).toContain("HASIL IDENTIFIKASI KATA ELEVENLABS SPEECH-TO-TEXT");
    expect(prompt).toContain("bahasa terdeteksi STT: ind");
    expect(prompt).toContain("hint pembicara STT: speaker_0");
    expect(prompt).toContain("Selamat pagi para Pandita");
    expect(prompt).toContain("Pandita ↔ 點傳師");
  });

  it("parses sttProvider and masks ElevenLabs key in toPublicAppConfig", () => {
    expect(parseSttProvider("elevenlabs", false)).toBe("elevenlabs");
    expect(parseSttProvider("ai_provider", true)).toBe("ai_provider");
    expect(parseSttProvider(undefined, true)).toBe("elevenlabs");
    expect(parseSttProvider(undefined, false)).toBe("ai_provider");

    const pub = toPublicAppConfig({
      aiProvider: "nvidia",
      geminiApiKey: "",
      geminiModel: "gemini-2.5-flash",
      openrouterApiKey: "",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaApiKey: "nvapi-1234567890",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      sttProvider: "elevenlabs",
      elevenlabsApiKey: "sk_test_abcdef8855",
      elevenlabsModel: "scribe_v3",
      vadSilenceMs: 900,
      vadMaxChunkMs: 7000,
    });

    expect(pub.sttProvider).toBe("elevenlabs");
    expect(pub.elevenlabsModel).toBe("scribe_v3");
    expect(pub.elevenlabsUseKeyterms).toBe(false);
    expect(pub.hasElevenlabsKey).toBe(true);
    expect(pub.elevenlabsKeyPreview).toBe("sk_t••••8855");

    const pubKeytermsOn = toPublicAppConfig({
      aiProvider: "gemini",
      geminiApiKey: "",
      geminiModel: "gemini-2.5-flash",
      openrouterApiKey: "",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaApiKey: "",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      elevenlabsUseKeyterms: true,
      vadSilenceMs: 900,
      vadMaxChunkMs: 7000,
    });
    expect(pubKeytermsOn.elevenlabsUseKeyterms).toBe(true);
  });
});

describe("Realtime WebSocket Scribe helpers", () => {
  it("encodes 48kHz Float32Array to 16kHz 16-bit PCM bytes and base64 round-trips", () => {
    const inputLength = 4800; // 0.1s at 48kHz -> 1600 samples at 16kHz -> 3200 bytes
    const samples = new Float32Array(inputLength);
    samples[0] = 1.5; // should clamp to +32767
    samples[inputLength - 1] = -1.5; // should clamp to -32768

    const pcm = encodePcm16kMonoBytes(samples, 48000);
    expect(pcm.byteLength).toBe(1600 * 2);

    const base64 = uint8ArrayToBase64(pcm);
    const decoded = Buffer.from(base64, "base64");
    expect(decoded.byteLength).toBe(pcm.byteLength);
    expect(new Uint8Array(decoded)).toEqual(pcm);
  });

  it("builds WSS URL with hardcoded scribe_v3_live, token, pcm_16000, and query params", () => {
    const urlStr = buildRealtimeScribeWsUrl({
      token: "sut_test_123",
      commitStrategy: "turn_prediction",
      multilangMode: true,
      languageCode: "ind",
      secondaryLanguages: ["zho", "eng"],
      keyterms: ["Pandita", "點傳師"],
      filterBackgroundAudio: true,
      diarize: true,
      noVerbatim: true,
    });

    const parsed = new URL(urlStr);
    expect(parsed.protocol).toBe("wss:");
    expect(parsed.hostname).toBe("api.elevenlabs.io");
    expect(parsed.pathname).toBe("/v1/speech-to-text/realtime");
    expect(parsed.searchParams.get("model_id")).toBe(ELEVENLABS_REALTIME_MODEL);
    expect(parsed.searchParams.get("model_id")).toBe("scribe_v3_live");
    expect(parsed.searchParams.get("token")).toBe("sut_test_123");
    expect(parsed.searchParams.get("audio_format")).toBe("pcm_16000");
    expect(parsed.searchParams.get("commit_strategy")).toBe("turn_prediction");
    expect(parsed.searchParams.get("multilang_mode")).toBe("true");
    expect(parsed.searchParams.get("filter_background_audio")).toBe("true");
    expect(parsed.searchParams.get("diarize")).toBe("true");
    expect(parsed.searchParams.get("no_verbatim")).toBe("true");
    expect(parsed.searchParams.get("language_code")).toBe("ind");
    expect(parsed.searchParams.getAll("secondary_languages")).toEqual([
      "zho",
      "eng",
    ]);
    expect(parsed.searchParams.getAll("keyterms")).toEqual(["Pandita", "點傳師"]);
  });

  it("mints single-use realtime_scribe token via ElevenLabsSttProvider", async () => {
    const createMock = vi.fn().mockResolvedValue({ token: "sut_minted_abc" });
    const mockClient = {
      tokens: { singleUse: { create: createMock } },
      speechToText: { convert: vi.fn() },
      user: { get: vi.fn() },
    } as unknown as ElevenLabsClient;

    const stt = new ElevenLabsSttProvider({ client: mockClient });
    const res = await stt.createRealtimeToken();

    expect(createMock).toHaveBeenCalledWith(
      "realtime_scribe",
      undefined,
      expect.objectContaining({ timeoutInSeconds: 15 })
    );
    expect(res).toEqual({ token: "sut_minted_abc" });
  });

  it("caps realtime keyterms total length under 1000 characters in helper and WS URL builder", () => {
    const longGlossary: GlossaryItemForPrompt[] = Array.from(
      { length: 60 },
      (_, idx) => ({
        termId: `IstilahPanjangNomor_${String(idx + 1).padStart(2, "0")}`,
        termZhTw: `繁體中文長詞彙編號_${String(idx + 1).padStart(2, "0")}`,
        pinyin: "",
        category: "general",
        notes: "",
      })
    );

    const keyterms = buildElevenLabsKeyterms(longGlossary, {
      maxTotalChars: MAX_REALTIME_KEYTERMS_TOTAL_CHARS,
    });
    const totalWithSeparators =
      keyterms.reduce((sum, t) => sum + t.length, 0) +
      Math.max(0, keyterms.length - 1);

    expect(keyterms.length).toBeGreaterThan(0);
    expect(totalWithSeparators).toBeLessThanOrEqual(
      MAX_REALTIME_KEYTERMS_TOTAL_CHARS
    );

    const rawLongTerms = Array.from(
      { length: 100 },
      (_, i) => `VeryLongGlossaryTerm_${String(i + 1).padStart(3, "0")}`
    );
    const parsed = new URL(
      buildRealtimeScribeWsUrl({
        token: "sut_cap_test",
        keyterms: rawLongTerms,
      })
    );
    const urlTerms = parsed.searchParams.getAll("keyterms");
    const urlTotalChars = urlTerms.reduce((sum, t) => sum + t.length, 0);
    expect(urlTerms.length).toBeGreaterThan(0);
    expect(urlTerms.length).toBeLessThan(100);
    expect(urlTotalChars).toBeLessThanOrEqual(950);
  });

  it("falls back from turn_prediction to vad and omits multilang_mode for scribe_v2_realtime_* models", () => {
    const parsed = new URL(
      buildRealtimeScribeWsUrl({
        token: "sut_v2_test",
        modelId: "scribe_v2_realtime_lite",
        commitStrategy: "turn_prediction",
        multilangMode: true,
      })
    );

    expect(parsed.searchParams.get("model_id")).toBe("scribe_v2_realtime_lite");
    expect(parsed.searchParams.get("commit_strategy")).toBe("vad");
    expect(parsed.searchParams.get("multilang_mode")).toBeNull();
  });

  it("omits keyterms when useKeyterms is false on ElevenLabsSttProvider.transcribe", async () => {
    const convertMock = vi.fn().mockResolvedValue({
      languageCode: "ind",
      languageProbability: 0.99,
      text: "Selamat pagi",
      words: [{ text: "Selamat", type: "word", logprob: -0.05 }],
    });
    const mockClient = {
      speechToText: { convert: convertMock },
      user: { get: vi.fn() },
    } as unknown as ElevenLabsClient;

    const stt = new ElevenLabsSttProvider({ client: mockClient });
    await stt.transcribe({
      audioBase64: Buffer.from("RIFFtest").toString("base64"),
      direction: "auto",
      glossary: [
        {
          termId: "Pandita",
          termZhTw: "點傳師",
          pinyin: "Diǎnchuánshī",
          category: "yiguandao",
          notes: "",
        },
      ],
      useKeyterms: false,
    });

    const [requestArg] = convertMock.mock.calls[0];
    expect(requestArg.keyterms).toBeUndefined();
  });
});
