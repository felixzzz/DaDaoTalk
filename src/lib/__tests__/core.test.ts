import { describe, expect, it } from "vitest";
import { supportsZeroThinking } from "../ai/gemini-provider";
import {
  buildTranscribeTranslatePrompt,
  parseJsonFromLLM,
} from "../ai/prompts";
import { determineAudioChannel } from "../audio/capture-engine";
import { encodeWav16kMonoBytes } from "../audio/wav-encoder";
import {
  buildMinutesMarkdown,
  buildMinutesWhatsAppText,
  type MinutesExportData,
} from "../export/markdown";
import { buildMinutesDocxBuffer } from "../export/docx";
import { parseProvider, toPublicAppConfig } from "../settings";
import { mergeDetectedSpeaker } from "../speakers";
import {
  normalizeGeminiModelsResponse,
  normalizeNvidiaModelsResponse,
  normalizeOpenRouterModelsResponse,
} from "../ai/models";

describe("buildTranscribeTranslatePrompt", () => {
  it("injects active glossary terms, Traditional Chinese rules, and domain expertise", () => {
    const prompt = buildTranscribeTranslatePrompt({
      direction: "auto",
      mode: "mimbar",
      contextNotes: "Ceramah Dharma Minggu pagi di Fo Tang Utama",
      glossary: [
        {
          termId: "Pandita",
          termZhTw: "點傳師",
          pinyin: "Diǎnchuánshī",
          category: "yiguandao",
          notes: "Pemimpin upacara transmisi Tao",
        },
        {
          termId: "Beton Bertulang",
          termZhTw: "鋼筋混凝土",
          pinyin: "Gāngjīn hùnníngtǔ",
          category: "construction",
          notes: "Struktur kolom utama",
        },
      ],
      recentSegments: [],
    });

    // Domain expertise & Traditional Chinese requirement
    expect(prompt).toContain("一貫道");
    expect(prompt).toContain("佛法");
    expect(prompt).toContain("儒家");
    expect(prompt).toContain("建築工程");
    expect(prompt).toContain("繁體中文");
    expect(prompt).toContain("JANGAN PERNAH menggunakan aksara Mandarin Sederhana");

    // Glossary injection
    expect(prompt).toContain("Pandita ↔ 點傳師 (Diǎnchuánshī)");
    expect(prompt).toContain("Pemimpin upacara transmisi Tao");
    expect(prompt).toContain("Beton Bertulang ↔ 鋼筋混凝土 (Gāngjīn hùnníngtǔ)");
    expect(prompt).toContain("Ceramah Dharma Minggu pagi di Fo Tang Utama");
  });

  it("applies a 5-segment sliding context window (dropping older segments)", () => {
    const recentSegments = Array.from({ length: 8 }, (_, idx) => ({
      detectedLang: "id",
      textId: `Kalimat segmen ke-${idx + 1}`,
      textZhTw: `第${idx + 1}段句子`,
    }));

    const prompt = buildTranscribeTranslatePrompt({
      direction: "id-to-zh",
      mode: "meeting",
      glossary: [],
      recentSegments,
    });

    // Segments 1..3 must be excluded
    expect(prompt).not.toContain("Kalimat segmen ke-1");
    expect(prompt).not.toContain("Kalimat segmen ke-2");
    expect(prompt).not.toContain("Kalimat segmen ke-3");

    // Segments 4..8 (last 5) must be included
    expect(prompt).toContain("Kalimat segmen ke-4");
    expect(prompt).toContain("Kalimat segmen ke-5");
    expect(prompt).toContain("Kalimat segmen ke-6");
    expect(prompt).toContain("Kalimat segmen ke-7");
    expect(prompt).toContain("Kalimat segmen ke-8");
    expect(prompt).toContain("第8段句子");
  });

  it("handles manualText input and empty glossary gracefully", () => {
    const prompt = buildTranscribeTranslatePrompt({
      direction: "zh-to-id",
      mode: "meeting",
      manualText: "我們明天討論佛堂建設進度。",
      glossary: [],
      recentSegments: [],
    });

    expect(prompt).toContain("我們明天討論佛堂建設進度。");
    expect(prompt).toContain('"isSpeech": true');
    expect(prompt).toContain("Tidak ada istilah khusus aktif");
  });
});

describe("parseJsonFromLLM", () => {
  it("parses clean JSON objects and arrays", () => {
    const obj = parseJsonFromLLM<{ isSpeech: boolean; textZhTw: string }>(
      '{"isSpeech": true, "textZhTw": "道親大家好"}'
    );
    expect(obj).toEqual({ isSpeech: true, textZhTw: "道親大家好" });

    const arr = parseJsonFromLLM<number[]>("[1, 2, 3]");
    expect(arr).toEqual([1, 2, 3]);
  });

  it("strips markdown json code fences", () => {
    const raw = [
      "```json",
      "{",
      '  "isSpeech": true,',
      '  "detectedLang": "mixed",',
      '  "textId": "Selamat pagi para Dao Qin",',
      '  "textZhTw": "各位道親早安"',
      "}",
      "```",
    ].join("\n");

    const parsed = parseJsonFromLLM<{
      isSpeech: boolean;
      detectedLang: string;
      textId: string;
      textZhTw: string;
    }>(raw);

    expect(parsed.isSpeech).toBe(true);
    expect(parsed.detectedLang).toBe("mixed");
    expect(parsed.textZhTw).toBe("各位道親早安");
  });

  it("extracts JSON embedded inside surrounding prose", () => {
    const raw =
      'Berikut hasil terjemahannya:\n{"isSpeech": false, "sourceText": ""}\nSemoga membantu.';
    const parsed = parseJsonFromLLM<{ isSpeech: boolean; sourceText: string }>(
      raw
    );
    expect(parsed).toEqual({ isSpeech: false, sourceText: "" });
  });

  it("throws on empty or malformed JSON", () => {
    expect(() => parseJsonFromLLM("")).toThrow();
    expect(() => parseJsonFromLLM("   \n\t  ")).toThrow();
    expect(() => parseJsonFromLLM("not json at all")).toThrow();
    expect(() => parseJsonFromLLM("{ invalid: json, }")).toThrow();
  });
});

describe("encodeWav16kMonoBytes", () => {
  function readAscii(bytes: Uint8Array, start: number, length: number): string {
    return String.fromCharCode(...bytes.slice(start, start + length));
  }

  it("produces a valid RIFF/WAVE header with 16000Hz mono 16-bit PCM", () => {
    // 0.1s of 440Hz sine wave at 48000Hz -> should downsample to 1600 samples at 16000Hz
    const inputSampleRate = 48000;
    const inputLength = 4800;
    const samples = new Float32Array(inputLength);
    for (let i = 0; i < inputLength; i++) {
      samples[i] = Math.sin((2 * Math.PI * 440 * i) / inputSampleRate) * 0.5;
    }

    const wav = encodeWav16kMonoBytes(samples, inputSampleRate);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

    const expectedSamples = 1600;
    const expectedDataSize = expectedSamples * 2; // 16-bit mono = 2 bytes/sample

    expect(wav.byteLength).toBe(44 + expectedDataSize);
    expect(readAscii(wav, 0, 4)).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(36 + expectedDataSize);
    expect(readAscii(wav, 8, 4)).toBe("WAVE");

    // fmt subchunk
    expect(readAscii(wav, 12, 4)).toBe("fmt ");
    expect(view.getUint32(16, true)).toBe(16); // PCM chunk size
    expect(view.getUint16(20, true)).toBe(1); // AudioFormat = PCM
    expect(view.getUint16(22, true)).toBe(1); // NumChannels = 1 (mono)
    expect(view.getUint32(24, true)).toBe(16000); // SampleRate = 16000Hz
    expect(view.getUint32(28, true)).toBe(32000); // ByteRate = 16000 * 1 * 2
    expect(view.getUint16(32, true)).toBe(2); // BlockAlign = 2
    expect(view.getUint16(34, true)).toBe(16); // BitsPerSample = 16

    // data subchunk
    expect(readAscii(wav, 36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(expectedDataSize);
  });

  it("handles 16kHz passthrough, clamping, and empty input safely", () => {
    const samples = new Float32Array([-2.0, -1.0, 0, 1.0, 2.0]);
    const wav = encodeWav16kMonoBytes(samples, 16000);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

    expect(wav.byteLength).toBe(44 + samples.length * 2);
    expect(view.getInt16(44, true)).toBe(-32768);
    expect(view.getInt16(46, true)).toBe(-32768);
    expect(view.getInt16(48, true)).toBe(0);
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(32767);

    const emptyWav = encodeWav16kMonoBytes(new Float32Array(0), 48000);
    expect(emptyWav.byteLength).toBe(44);
    expect(readAscii(emptyWav, 0, 4)).toBe("RIFF");
  });
});

describe("Minutes export (Markdown, WhatsApp, DOCX)", () => {
  const sampleData: MinutesExportData = {
    title: "Rapat Koordinasi Pembangunan Fo Tang Baru",
    roomCode: "FT2026",
    mode: "meeting",
    createdAt: "2026-12-17T09:00:00.000Z",
    endedAt: "2026-12-17T10:30:00.000Z",
    contextNotes: "Pembahasan struktur beton & ruang sembahyang lantai 2",
    summaryId:
      "Rapat membahas progres pengecoran struktur lantai 2 dan penyesuaian desain altar Fo Tang.",
    summaryZhTw: "本次會議討論二樓結構澆置進度以及佛堂神桌設計調整。",
    keyPoints: [
      {
        id: "Pengecoran kolom utama selesai 80% | sesuai jadwal",
        zhTw: "主要柱體澆置已完成百分之八十，符合進度。",
      },
    ],
    decisions: [
      {
        id: "Menyetujui penggunaan kayu jati untuk altar utama",
        zhTw: "同意主佛堂神桌採用柚木材質。",
      },
    ],
    actionItems: [
      {
        taskId: "Finalisasi RAB pekerjaan MEP lantai 2",
        taskZhTw: "完成二樓機電工程預算書定稿",
        pic: "Budi Santoso",
        deadline: "2026-12-24",
      },
    ],
    segments: [
      {
        seq: 1,
        detectedLang: "mixed",
        textId: "Selamat pagi, hari ini kita meninjau progres pembangunan Fo Tang.",
        textZhTw: "大家早安，今天我們檢視佛堂的建設進度。",
        pinyin: "Dàjiā zǎo'ān, jīntiān wǒmen jiǎnshì Fótáng de jiànshè jìndù.",
        createdAt: "2026-12-17T09:05:00.000Z",
      },
    ],
  };

  it("builds complete bilingual Markdown with escaped pipe characters", () => {
    const md = buildMinutesMarkdown(sampleData);

    expect(md).toContain("# Notulensi Dwibahasa / 雙語會議記錄");
    expect(md).toContain("## Rapat Koordinasi Pembangunan Fo Tang Baru");
    expect(md).toContain("`FT2026`");
    expect(md).toContain(sampleData.summaryId);
    expect(md).toContain(sampleData.summaryZhTw);
    // Pipe inside table cell must be escaped
    expect(md).toContain("selesai 80% \\| sesuai jadwal");
    expect(md).toContain("Menyetujui penggunaan kayu jati untuk altar utama");
    expect(md).toContain("Budi Santoso");
    expect(md).toContain("2026-12-24");
    expect(md).toContain("Dàjiā zǎo'ān");
  });

  it("builds clean WhatsApp-formatted bilingual text", () => {
    const wa = buildMinutesWhatsAppText(sampleData);

    expect(wa).toContain("*NOTULENSI DWIBAHASA / 雙語會議記錄*");
    expect(wa).toContain("*Rapat Koordinasi Pembangunan Fo Tang Baru*");
    expect(wa).toContain("Kode: FT2026");
    expect(wa).toContain(sampleData.summaryId);
    expect(wa).toContain(sampleData.summaryZhTw);
    expect(wa).toContain("*2. POIN UTAMA / 主要重點*");
    expect(wa).toContain("*3. KEPUTUSAN / 決議事項*");
    expect(wa).toContain("*4. TINDAK LANJUT / 待辦事項*");
    expect(wa).toContain("PIC: Budi Santoso | Tenggat: 2026-12-24");
  });

  it("builds a valid non-empty DOCX (ZIP) buffer starting with PK header", async () => {
    const buf = await buildMinutesDocxBuffer(sampleData);

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.byteLength).toBeGreaterThan(1000);
    // ZIP/DOCX local file header magic bytes: "PK\x03\x04"
    expect(buf[0]).toBe(0x50); // 'P'
    expect(buf[1]).toBe(0x4b); // 'K'
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
  });

  it("handles empty lists in DOCX and Markdown generation without error", async () => {
    const emptyData: MinutesExportData = {
      title: "Sesi Singkat",
      roomCode: "ABC123",
      mode: "mimbar",
      createdAt: new Date("2026-12-17T11:00:00.000Z"),
      summaryId: "",
      summaryZhTw: "",
      keyPoints: [],
      decisions: [],
      actionItems: [],
      segments: [],
    };

    const md = buildMinutesMarkdown(emptyData);
    expect(md).toContain("Mimbar / Ceramah (講道／法會)");
    expect(md).toContain("_Tidak ada poin pembahasan._");

    const buf = await buildMinutesDocxBuffer(emptyData);
    expect(buf.byteLength).toBeGreaterThan(500);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
  });
});

describe("Provider settings & model list normalization", () => {
  it("parses gemini, openrouter, and nvidia providers with safe fallback", () => {
    expect(parseProvider("gemini")).toBe("gemini");
    expect(parseProvider("openrouter")).toBe("openrouter");
    expect(parseProvider("nvidia")).toBe("nvidia");
    expect(parseProvider("unknown")).toBe("gemini");
    expect(parseProvider(undefined)).toBe("gemini");
  });

  it("masks API keys and exposes nvidia status in toPublicAppConfig", () => {
    const pub = toPublicAppConfig({
      aiProvider: "nvidia",
      geminiApiKey: "AIzaSy1234567890",
      geminiModel: "gemini-2.5-flash",
      openrouterApiKey: "",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaApiKey: "nvapi-secret-key-9876",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      vadSilenceMs: 900,
      vadMaxChunkMs: 7000,
    });

    expect(pub.aiProvider).toBe("nvidia");
    expect(pub.hasGeminiKey).toBe(true);
    expect(pub.hasOpenrouterKey).toBe(false);
    expect(pub.hasNvidiaKey).toBe(true);
    expect(pub.nvidiaKeyPreview).toBe("nvap••••9876");
    expect(pub.nvidiaModel).toBe("meta/llama-3.3-70b-instruct");
  });

  it("normalizes Gemini, OpenRouter, and NVIDIA model responses", () => {
    const geminiModels = normalizeGeminiModelsResponse({
      models: [
        {
          name: "models/gemini-2.5-flash",
          displayName: "Gemini 2.5 Flash",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/embedding-001",
          displayName: "Embedding 001",
          supportedGenerationMethods: ["embedContent"],
        },
      ],
    });
    expect(geminiModels).toEqual([
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", supportsAudio: true },
    ]);

    const openrouterModels = normalizeOpenRouterModelsResponse({
      data: [
        {
          id: "meta-llama/llama-3.3-70b-instruct",
          name: "Llama 3.3",
          architecture: { input_modalities: ["text"] },
        },
        {
          id: "google/gemini-2.5-flash",
          name: "Gemini 2.5 Flash",
          architecture: { input_modalities: ["text", "audio"] },
        },
      ],
    });
    expect(openrouterModels[0]).toEqual({
      id: "google/gemini-2.5-flash",
      name: "Gemini 2.5 Flash",
      supportsAudio: true,
    });

    const nvidiaModels = normalizeNvidiaModelsResponse({
      data: [
        { id: "qwen/qwen2.5-72b-instruct" },
        { id: "meta/llama-3.3-70b-instruct" },
      ],
    });
    expect(nvidiaModels.map((m) => m.id)).toEqual([
      "meta/llama-3.3-70b-instruct",
      "qwen/qwen2.5-72b-instruct",
    ]);
  });
});

describe("Latency optimization & speaker diarization", () => {
  it("detects Gemini 2.5 Flash models eligible for thinkingBudget=0", () => {
    expect(supportsZeroThinking("gemini-2.5-flash")).toBe(true);
    expect(supportsZeroThinking("gemini-2.5-flash-lite")).toBe(true);
    expect(supportsZeroThinking("gemini-2.5-flash-preview-05-20")).toBe(true);
    expect(supportsZeroThinking("gemini-2.5-pro")).toBe(false);
    expect(supportsZeroThinking("gemini-2.0-flash")).toBe(false);
  });

  it("determines physical audio channel from source mode and RMS levels", () => {
    expect(determineAudioChannel("mic", 0.01, 0.05)).toBe("mic");
    expect(determineAudioChannel("tab", 0.05, 0.01)).toBe("tab");
    expect(determineAudioChannel("mixed", 0.04, 0.005)).toBe("mic");
    expect(determineAudioChannel("mixed", 0.004, 0.03)).toBe("tab");
    expect(determineAudioChannel("mixed", 0.025, 0.022)).toBe("mixed");
  });

  it("merges detected speakers, reuses existing profiles, and assigns new colors", () => {
    const first = mergeDetectedSpeaker([], {
      speakerId: "spk_1",
      speakerLabel: "Pandita Lin",
      voiceHint: "pria, Mandarin Taiwan",
      channel: "mic",
    });
    expect(first.changed).toBe(true);
    expect(first.speakers).toHaveLength(1);
    expect(first.speaker.id).toBe("spk_1");
    expect(first.speaker.label).toBe("Pandita Lin");

    // Reuses existing speaker by ID without duplicating
    const reuse = mergeDetectedSpeaker(first.speakers, {
      speakerId: "spk_1",
      speakerLabel: "Pembicara 1",
      voiceHint: "pria",
      channel: "mic",
    });
    expect(reuse.changed).toBe(false);
    expect(reuse.speakers).toHaveLength(1);
    expect(reuse.speaker.label).toBe("Pandita Lin");

    // Adds second distinct speaker with a different color
    const second = mergeDetectedSpeaker(reuse.speakers, {
      speakerId: "spk_2",
      speakerLabel: "Pak Budi",
      voiceHint: "pria, Bahasa Indonesia",
      channel: "tab",
    });
    expect(second.changed).toBe(true);
    expect(second.speakers).toHaveLength(2);
    expect(second.speaker.color).not.toBe(first.speaker.color);
  });

  it("injects speaker roster, pinned speaker, channel hint, and pinyin skip flag into prompt", () => {
    const prompt = buildTranscribeTranslatePrompt({
      direction: "auto",
      mode: "meeting",
      glossary: [],
      recentSegments: [
        {
          detectedLang: "id",
          textId: "Selamat pagi semua",
          textZhTw: "大家早安",
          speakerId: "spk_1",
          speakerLabel: "Pak Budi",
        },
      ],
      includePinyin: false,
      audioChannel: "tab",
      knownSpeakers: [
        {
          id: "spk_1",
          label: "Pak Budi",
          color: "amber",
          voiceHint: "pria, kontraktor",
          channel: "tab",
        },
      ],
      pinnedSpeaker: { id: "spk_1", label: "Pak Budi" },
    });

    expect(prompt).toContain("Audio Tab Meeting Online");
    expect(prompt).toContain('id="spk_1", label="Pak Budi"');
    expect(prompt).toContain('Dimatikan oleh operator — isi "pinyin": ""');
    expect(prompt).toContain("Pak Budi (spk_1)");
  });
});
