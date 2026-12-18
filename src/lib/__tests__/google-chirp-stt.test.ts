import type { v2 } from "@google-cloud/speech";
import { describe, expect, it, vi } from "vitest";
import { parseSttProvider, toPublicAppConfig } from "../settings";
import {
  GoogleChirpSttProvider,
  buildGoogleAdaptationPhrases,
  buildGoogleApiEndpoint,
  buildGoogleRecognizerPath,
  extractGoogleCredentialsPreview,
  mapDirectionToGoogleLanguageCodes,
  mapGoogleLanguageCode,
  parseGoogleServiceAccountJson,
} from "../stt/google-chirp-stt";

const SAMPLE_SA_JSON = JSON.stringify({
  type: "service_account",
  project_id: "dadaotalk-prod",
  private_key_id: "key-1",
  private_key: "-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n",
  client_email: "stt-worker@dadaotalk-prod.iam.gserviceaccount.com",
});

describe("Google Chirp STT helpers", () => {
  it("parses valid Service Account JSON and extracts safe preview without private_key", () => {
    const parsed = parseGoogleServiceAccountJson(SAMPLE_SA_JSON);
    expect(parsed.client_email).toBe(
      "stt-worker@dadaotalk-prod.iam.gserviceaccount.com"
    );
    expect(parsed.project_id).toBe("dadaotalk-prod");
    expect(parsed.private_key).toContain("BEGIN PRIVATE KEY");

    expect(extractGoogleCredentialsPreview(SAMPLE_SA_JSON)).toBe(
      "stt-worker@dadaotalk-prod.iam.gserviceaccount.com"
    );
    expect(extractGoogleCredentialsPreview("not json")).toBe("");
    expect(() => parseGoogleServiceAccountJson("{}")).toThrow(
      /client_email/i
    );
  });

  it("builds regional API endpoints and recognizer paths", () => {
    expect(buildGoogleApiEndpoint("asia-southeast1")).toBe(
      "asia-southeast1-speech.googleapis.com"
    );
    expect(buildGoogleApiEndpoint("global")).toBe("speech.googleapis.com");
    expect(buildGoogleRecognizerPath("my-proj", "asia-southeast1")).toBe(
      "projects/my-proj/locations/asia-southeast1/recognizers/_"
    );
  });

  it("maps translation directions, adaptation phrases, and language codes", () => {
    expect(mapDirectionToGoogleLanguageCodes("id-to-zh")).toEqual([
      "id-ID",
      "cmn-Hant-TW",
    ]);
    expect(mapDirectionToGoogleLanguageCodes("zh-to-id")).toEqual([
      "cmn-Hant-TW",
      "id-ID",
    ]);
    expect(mapDirectionToGoogleLanguageCodes("auto")).toEqual([
      "id-ID",
      "cmn-Hant-TW",
    ]);

    const phrases = buildGoogleAdaptationPhrases([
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
    ]);
    expect(phrases).toEqual([
      { value: "Pandita", boost: 10 },
      { value: "點傳師", boost: 10 },
    ]);

    expect(mapGoogleLanguageCode("cmn-Hant-TW")).toBe("zh-TW");
    expect(mapGoogleLanguageCode("zh-TW")).toBe("zh-TW");
    expect(mapGoogleLanguageCode("id-ID")).toBe("id");
  });
});

describe("GoogleChirpSttProvider", () => {
  it("transcribes audio via recognize() with PhraseSet adaptation", async () => {
    const recognizeMock = vi.fn().mockResolvedValue([
      {
        results: [
          {
            languageCode: "cmn-Hant-TW",
            alternatives: [{ transcript: "各位道親大家好" }],
          },
        ],
      },
    ]);

    const mockClient = {
      recognize: recognizeMock,
      listRecognizers: vi.fn(),
    } as unknown as v2.SpeechClient;

    const chirp = new GoogleChirpSttProvider({
      projectId: "dadaotalk-prod",
      location: "asia-southeast1",
      model: "chirp_2",
      client: mockClient,
    });

    const result = await chirp.transcribe({
      audioBase64: Buffer.from("RIFFtest").toString("base64"),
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
      usePhraseSet: true,
    });

    expect(recognizeMock).toHaveBeenCalledTimes(1);
    const [req] = recognizeMock.mock.calls[0];
    expect(req.recognizer).toBe(
      "projects/dadaotalk-prod/locations/asia-southeast1/recognizers/_"
    );
    expect(req.config.model).toBe("chirp_2");
    expect(req.config.languageCodes).toEqual(["cmn-Hant-TW", "id-ID"]);
    expect(req.config.adaptation.phraseSets[0].inlinePhraseSet.phrases).toEqual([
      { value: "Dao Qin", boost: 10 },
      { value: "道親", boost: 10 },
    ]);

    expect(result).toEqual({
      isSpeech: true,
      text: "各位道親大家好",
      languageCode: "cmn-Hant-TW",
      detectedLang: "zh-TW",
    });
  });

  it("tests connection via listRecognizers without billing STT minutes", async () => {
    const listRecognizersMock = vi.fn().mockResolvedValue([[]]);
    const mockClient = {
      recognize: vi.fn(),
      listRecognizers: listRecognizersMock,
    } as unknown as v2.SpeechClient;

    const chirp = new GoogleChirpSttProvider({
      projectId: "dadaotalk-prod",
      location: "asia-southeast1",
      model: "chirp_3",
      client: mockClient,
    });

    const res = await chirp.testConnection();
    expect(listRecognizersMock).toHaveBeenCalledWith(
      {
        parent: "projects/dadaotalk-prod/locations/asia-southeast1",
        pageSize: 1,
      },
      expect.objectContaining({ timeout: 15000 })
    );
    expect(res.ok).toBe(true);
    expect(res.provider).toBe("google_chirp");
    expect(res.message).toContain("chirp_3");
  });
});

describe("Settings multi-transport STT modes & secret safety", () => {
  it("parses all 5 STT modes with safe fallback defaults", () => {
    expect(parseSttProvider("elevenlabs", false, false)).toBe("elevenlabs");
    expect(parseSttProvider("elevenlabs_wss", false, false)).toBe(
      "elevenlabs_wss"
    );
    expect(parseSttProvider("google_chirp_http", false, false)).toBe(
      "google_chirp_http"
    );
    expect(parseSttProvider("google_chirp_grpc", false, false)).toBe(
      "google_chirp_grpc"
    );
    expect(parseSttProvider("ai_provider", true, true)).toBe("ai_provider");
    expect(parseSttProvider(undefined, false, true)).toBe("google_chirp_http");
    expect(parseSttProvider(undefined, true, true)).toBe("elevenlabs");
    expect(parseSttProvider(undefined, false, false)).toBe("ai_provider");
  });

  it("never leaks private_key in toPublicAppConfig while exposing safe preview", () => {
    const pub = toPublicAppConfig({
      aiProvider: "nvidia",
      geminiApiKey: "",
      geminiModel: "gemini-2.5-flash",
      openrouterApiKey: "",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaApiKey: "nvapi-1234",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      sttProvider: "google_chirp_grpc",
      googleCloudCredentialsJson: SAMPLE_SA_JSON,
      googleCloudLocation: "asia-southeast1",
      googleCloudModel: "chirp_2",
      googleChirpGrpcProxyUrl: "ws://localhost:3001",
      googleChirpUsePhraseSet: true,
      sttAutoSleepEnabled: true,
      sttAutoSleepSecs: 8,
      vadSilenceMs: 900,
      vadMaxChunkMs: 7000,
    });

    expect(pub.sttProvider).toBe("google_chirp_grpc");
    expect(pub.hasGoogleCredentials).toBe(true);
    expect(pub.googleCloudProjectId).toBe("dadaotalk-prod");
    expect(pub.googleCredentialsPreview).toBe(
      "stt-worker@dadaotalk-prod.iam.gserviceaccount.com"
    );
    expect(JSON.stringify(pub)).not.toContain("BEGIN PRIVATE KEY");
    expect(pub.sttAutoSleepEnabled).toBe(true);
    expect(pub.sttAutoSleepSecs).toBe(8);
  });
});
