import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OpenAICompatHttpError,
  requestOpenAICompatChatCompletion,
} from "../ai/openai-compat";
import { NvidiaProvider } from "../ai/nvidia-provider";
import {
  classifyGeminiSupportsAudio,
  classifyNvidiaSupportsAudio,
  normalizeGeminiModelsResponse,
  normalizeNvidiaModelsResponse,
  normalizeOpenRouterModelsResponse,
} from "../ai/models";
import { AudioCaptureEngine, VadStateMachine } from "../audio/capture-engine";

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeFrame(samples: number, amplitude: number): Float32Array {
  const arr = new Float32Array(samples);
  arr.fill(amplitude);
  return arr;
}

describe("requestOpenAICompatChatCompletion reliability", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("retries with backoff on HTTP 429 and 503 and succeeds on 3rd attempt", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        makeJsonResponse({ error: { message: "Rate limited" } }, 429)
      )
      .mockResolvedValueOnce(
        makeJsonResponse({ error: { message: "Service unavailable" } }, 503)
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [{ message: { content: '{"ok": true}' } }],
        })
      );

    const text = await requestOpenAICompatChatCompletion({
      url: "https://example.test/v1/chat/completions",
      providerLabel: "TestProvider",
      apiKey: "test-key",
      model: "test-model",
      messages: [{ role: "user", content: "hello" }],
      temperature: 0.2,
      baseDelayMs: 1,
      maxRetries: 2,
    });

    expect(text).toBe('{"ok": true}');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries on transient network error and throws after exhausting retries", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new TypeError("fetch failed"));

    await expect(
      requestOpenAICompatChatCompletion({
        url: "https://example.test/v1/chat/completions",
        providerLabel: "TestProvider",
        apiKey: "test-key",
        model: "test-model",
        messages: [{ role: "user", content: "hello" }],
        temperature: 0.2,
        baseDelayMs: 1,
        maxRetries: 2,
      })
    ).rejects.toThrow("TestProvider error: fetch failed");

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("sends response_format when jsonMode is true and falls back once on HTTP 400", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        makeJsonResponse(
          { error: { message: "response_format json_object is not supported" } },
          400
        )
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [{ message: { content: '{"isSpeech": true}' } }],
        })
      );

    const text = await requestOpenAICompatChatCompletion({
      url: "https://example.test/v1/chat/completions",
      providerLabel: "TestProvider",
      apiKey: "test-key",
      model: "test-model",
      messages: [{ role: "user", content: "translate" }],
      temperature: 0.2,
      jsonMode: true,
      baseDelayMs: 1,
    });

    expect(text).toBe('{"isSpeech": true}');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));

    expect(firstBody.response_format).toEqual({ type: "json_object" });
    expect(secondBody.response_format).toBeUndefined();
  });

  it("throws OpenAICompatHttpError with status when non-retryable 422 fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      makeJsonResponse({ detail: "Unprocessable entity" }, 422)
    );

    await expect(
      requestOpenAICompatChatCompletion({
        url: "https://example.test/v1/chat/completions",
        providerLabel: "NVIDIA NIM",
        apiKey: "test-key",
        model: "meta/llama-3.3-70b-instruct",
        messages: [{ role: "user", content: "hello" }],
        temperature: 0.2,
        baseDelayMs: 1,
      })
    ).rejects.toMatchObject({
      name: "OpenAICompatHttpError",
      status: 422,
    } satisfies Partial<OpenAICompatHttpError>);
  });

  it("surfaces a helpful Indonesian audio warning in NvidiaProvider on 400/422 with audioBase64", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      makeJsonResponse({ error: { message: "Invalid input_audio field" } }, 400)
    );

    const provider = new NvidiaProvider({
      apiKey: "nvapi-test",
      model: "meta/llama-3.3-70b-instruct",
    });

    await expect(
      provider.transcribeAndTranslate({
        audioBase64: "UklGRiQAAABXQVZFZm10",
        mimeType: "audio/wav",
        direction: "auto",
        mode: "meeting",
        glossary: [],
        recentSegments: [],
      })
    ).rejects.toThrow(/tidak mendukung input audio/i);
  });
});

describe("models.ts supportsAudio classification", () => {
  it("classifies Gemini models accurately", () => {
    expect(classifyGeminiSupportsAudio("gemini-1.5-pro")).toBe(true);
    expect(classifyGeminiSupportsAudio("gemini-2.0-flash")).toBe(true);
    expect(classifyGeminiSupportsAudio("gemini-2.5-flash")).toBe(true);
    expect(classifyGeminiSupportsAudio("gemini-3-pro-preview")).toBe(true);
    expect(classifyGeminiSupportsAudio("gemini-3.0-flash")).toBe(true);

    expect(classifyGeminiSupportsAudio("embedding-001")).toBe(false);
    expect(classifyGeminiSupportsAudio("imagen-3.0-generate-002")).toBe(false);
    expect(classifyGeminiSupportsAudio("veo-2.0-generate-001")).toBe(false);
    expect(classifyGeminiSupportsAudio("gemma-3-27b-it")).toBe(false);

    const normalized = normalizeGeminiModelsResponse({
      models: [
        {
          name: "models/gemma-3-27b-it",
          displayName: "Gemma 3 27B",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/gemini-2.5-flash",
          displayName: "Gemini 2.5 Flash",
          supportedGenerationMethods: ["generateContent"],
        },
      ],
    });

    expect(normalized).toEqual([
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", supportsAudio: true },
      { id: "gemma-3-27b-it", name: "Gemma 3 27B", supportsAudio: false },
    ]);
  });

  it("classifies OpenRouter models from architecture.input_modalities", () => {
    const normalized = normalizeOpenRouterModelsResponse({
      data: [
        {
          id: "meta-llama/llama-3.3-70b-instruct",
          name: "Llama 3.3",
          architecture: { input_modalities: ["text"] },
        },
        {
          id: "google/gemini-2.5-flash",
          name: "Gemini 2.5 Flash",
          architecture: { input_modalities: ["text", "audio", "image"] },
        },
        {
          id: "custom/unknown-model",
          name: "Unknown Model",
        },
      ],
    });

    expect(normalized[0]).toEqual({
      id: "google/gemini-2.5-flash",
      name: "Gemini 2.5 Flash",
      supportsAudio: true,
    });
    expect(
      normalized.find((m) => m.id === "meta-llama/llama-3.3-70b-instruct")
        ?.supportsAudio
    ).toBe(false);
    expect(
      normalized.find((m) => m.id === "custom/unknown-model")?.supportsAudio
    ).toBe(false);
  });

  it("classifies NVIDIA models using audio/omni/speech heuristics", () => {
    expect(classifyNvidiaSupportsAudio("nvidia/parakeet-ctc-1.1b")).toBe(true);
    expect(classifyNvidiaSupportsAudio("qwen/qwen2.5-omni-7b")).toBe(true);
    expect(classifyNvidiaSupportsAudio("openai/whisper-large-v3")).toBe(true);
    expect(classifyNvidiaSupportsAudio("nvidia/canary-1b")).toBe(true);

    expect(classifyNvidiaSupportsAudio("meta/llama-3.3-70b-instruct")).toBe(
      false
    );
    expect(classifyNvidiaSupportsAudio("mistralai/mistral-large-2")).toBe(
      false
    );
    expect(classifyNvidiaSupportsAudio("deepseek-ai/deepseek-r1")).toBe(false);
    expect(classifyNvidiaSupportsAudio("qwen/qwen2.5-72b-instruct")).toBe(
      false
    );

    const normalized = normalizeNvidiaModelsResponse({
      data: [
        { id: "meta/llama-3.3-70b-instruct" },
        { id: "qwen/qwen2.5-omni-7b" },
        { id: "deepseek-ai/deepseek-r1" },
      ],
    });

    expect(normalized[0]).toEqual({
      id: "qwen/qwen2.5-omni-7b",
      name: "qwen/qwen2.5-omni-7b",
      supportsAudio: true,
    });
    expect(normalized[1].supportsAudio).toBe(false);
    expect(normalized[2].supportsAudio).toBe(false);
  });
});

describe("VadStateMachine & AudioCaptureEngine VAD logic", () => {
  const SAMPLE_RATE = 16_000;
  const FRAME_100MS = 1_600; // 100ms at 16kHz

  it("emits a chunk when silence reaches vadSilenceMs after sufficient speech", () => {
    const vad = new VadStateMachine({
      vadSilenceMs: 400,
      vadMaxChunkMs: 5000,
      rmsThreshold: 0.02,
      minSpeechMs: 300,
      preRollMs: 200,
    });

    // 400ms of voice (4 frames * 100ms)
    for (let i = 0; i < 4; i++) {
      expect(vad.processFrame(makeFrame(FRAME_100MS, 0.1), SAMPLE_RATE)).toBeNull();
    }

    // 300ms of silence -> not yet cutoff
    for (let i = 0; i < 3; i++) {
      expect(vad.processFrame(makeFrame(FRAME_100MS, 0.0), SAMPLE_RATE)).toBeNull();
    }

    // 4th silent frame hits 400ms silence cutoff -> emits 800ms total
    const emitted = vad.processFrame(makeFrame(FRAME_100MS, 0.0), SAMPLE_RATE);
    expect(emitted).not.toBeNull();
    expect(emitted?.length).toBe(8 * FRAME_100MS);
  });

  it("emits a chunk when continuous speech reaches vadMaxChunkMs", () => {
    const vad = new VadStateMachine({
      vadSilenceMs: 900,
      vadMaxChunkMs: 2000,
      rmsThreshold: 0.02,
      minSpeechMs: 300,
      preRollMs: 0,
    });

    // 19 frames (1900ms) -> still accumulating
    for (let i = 0; i < 19; i++) {
      expect(vad.processFrame(makeFrame(FRAME_100MS, 0.1), SAMPLE_RATE)).toBeNull();
    }

    // 20th frame hits 2000ms maxChunkMs -> emits immediately
    const emitted = vad.processFrame(makeFrame(FRAME_100MS, 0.1), SAMPLE_RATE);
    expect(emitted).not.toBeNull();
    expect(emitted?.length).toBe(20 * FRAME_100MS);
  });

  it("filters out short noise bursts below minSpeechMs", () => {
    const vad = new VadStateMachine({
      vadSilenceMs: 300,
      vadMaxChunkMs: 5000,
      rmsThreshold: 0.02,
      minSpeechMs: 350,
      preRollMs: 100,
    });

    // 200ms burst (< 350ms minSpeechMs)
    expect(vad.processFrame(makeFrame(FRAME_100MS, 0.1), SAMPLE_RATE)).toBeNull();
    expect(vad.processFrame(makeFrame(FRAME_100MS, 0.1), SAMPLE_RATE)).toBeNull();

    // 300ms silence -> cutoff triggered, but discarded due to minSpeechMs
    expect(vad.processFrame(makeFrame(FRAME_100MS, 0.0), SAMPLE_RATE)).toBeNull();
    expect(vad.processFrame(makeFrame(FRAME_100MS, 0.0), SAMPLE_RATE)).toBeNull();
    expect(vad.processFrame(makeFrame(FRAME_100MS, 0.0), SAMPLE_RATE)).toBeNull();
  });

  it("preserves bounded pre-roll samples before speech onset", () => {
    const vad = new VadStateMachine({
      vadSilenceMs: 300,
      vadMaxChunkMs: 5000,
      rmsThreshold: 0.05,
      minSpeechMs: 300,
      preRollMs: 200, // keep at most 2 frames of 100ms
    });

    // Feed 5 quiet frames with distinct marker amplitudes below threshold (0.05)
    vad.processFrame(makeFrame(FRAME_100MS, 0.001), SAMPLE_RATE);
    vad.processFrame(makeFrame(FRAME_100MS, 0.002), SAMPLE_RATE);
    vad.processFrame(makeFrame(FRAME_100MS, 0.003), SAMPLE_RATE);
    vad.processFrame(makeFrame(FRAME_100MS, 0.004), SAMPLE_RATE);
    vad.processFrame(makeFrame(FRAME_100MS, 0.005), SAMPLE_RATE);

    // 300ms voice
    for (let i = 0; i < 3; i++) {
      expect(vad.processFrame(makeFrame(FRAME_100MS, 0.2), SAMPLE_RATE)).toBeNull();
    }

    // 300ms silence -> emits pre-roll (2 frames: 0.004, 0.005) + 3 voice + 3 silence = 8 frames
    vad.processFrame(makeFrame(FRAME_100MS, 0.0), SAMPLE_RATE);
    vad.processFrame(makeFrame(FRAME_100MS, 0.0), SAMPLE_RATE);
    const emitted = vad.processFrame(makeFrame(FRAME_100MS, 0.0), SAMPLE_RATE);

    expect(emitted).not.toBeNull();
    expect(emitted?.length).toBe(8 * FRAME_100MS);
    // First pre-roll frame should be 0.004 (frames 0.001..0.003 trimmed)
    expect(emitted![0]).toBeCloseTo(0.004, 5);
    expect(emitted![FRAME_100MS]).toBeCloseTo(0.005, 5);
    // First voice sample starts after 2 pre-roll frames
    expect(emitted![2 * FRAME_100MS]).toBeCloseTo(0.2, 5);
  });

  it("exposes getRmsThreshold and updates threshold on AudioCaptureEngine", () => {
    const engine = new AudioCaptureEngine({
      sourceMode: "mic",
      rmsThreshold: 0.025,
      onChunk: () => {},
    });

    expect(engine.getRmsThreshold()).toBe(0.025);
    engine.updateVadConfig({ rmsThreshold: 0.04 });
    expect(engine.getRmsThreshold()).toBe(0.04);
    // Clamped minimum 0.002
    engine.updateVadConfig({ rmsThreshold: 0.0001 });
    expect(engine.getRmsThreshold()).toBe(0.002);
  });
});
