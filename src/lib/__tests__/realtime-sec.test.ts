import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  isEncryptedSecret,
} from "../crypto";
import {
  createAuthToken,
  isAuthEnabled,
  verifyAuthToken,
  verifyOperatorPin,
} from "../auth";
import {
  emitSegment,
  emitSegmentDeleted,
  emitSegmentUpdated,
  emitSessionStatus,
  realtimeBus,
  subscribeSession,
  type RealtimeEvent,
  type TranscriptSegment,
} from "../realtime";
import {
  DEFAULT_VAD_RMS_THRESHOLD,
  MAX_VAD_RMS_THRESHOLD,
  MIN_VAD_RMS_THRESHOLD,
  parseVadRmsThreshold,
  toPublicAppConfig,
} from "../settings";

const ORIGINAL_APP_SECRET = process.env.APP_SECRET;
const ORIGINAL_OPERATOR_PIN = process.env.OPERATOR_PIN;

function restoreEnv() {
  if (ORIGINAL_APP_SECRET === undefined) {
    delete process.env.APP_SECRET;
  } else {
    process.env.APP_SECRET = ORIGINAL_APP_SECRET;
  }

  if (ORIGINAL_OPERATOR_PIN === undefined) {
    delete process.env.OPERATOR_PIN;
  } else {
    process.env.OPERATOR_PIN = ORIGINAL_OPERATOR_PIN;
  }
}

describe("crypto (AES-256-GCM secrets at rest)", () => {
  beforeEach(() => {
    delete process.env.APP_SECRET;
  });

  afterEach(() => {
    restoreEnv();
  });

  it("passes through plaintext cleanly when APP_SECRET is not set", () => {
    const plain = "AIzaSy-plain-key-1234";
    expect(encryptSecret(plain)).toBe(plain);
    expect(isEncryptedSecret(plain)).toBe(false);
    expect(decryptSecret(plain)).toBe(plain);
  });

  it("encrypts with enc:v1: prefix and roundtrips when APP_SECRET is set", () => {
    process.env.APP_SECRET = "super-secret-master-key-for-tests";
    const plain = "nvapi-secret-key-繁體中文-9876";

    const enc1 = encryptSecret(plain);
    const enc2 = encryptSecret(plain);

    expect(isEncryptedSecret(enc1)).toBe(true);
    expect(enc1.startsWith("enc:v1:")).toBe(true);
    expect(enc1).not.toBe(plain);
    // Random IV ensures identical plaintexts produce different ciphertexts
    expect(enc1).not.toBe(enc2);

    expect(decryptSecret(enc1)).toBe(plain);
    expect(decryptSecret(enc2)).toBe(plain);
  });

  it("returns legacy plaintext as-is even when APP_SECRET is set", () => {
    process.env.APP_SECRET = "configured-secret";
    expect(decryptSecret("sk-or-legacy-plaintext-key")).toBe(
      "sk-or-legacy-plaintext-key"
    );
    expect(decryptSecret("")).toBe("");
    expect(encryptSecret("")).toBe("");
  });

  it("throws when decrypting with a wrong or missing APP_SECRET", () => {
    process.env.APP_SECRET = "original-secret";
    const encrypted = encryptSecret("AIzaSy-top-secret");

    process.env.APP_SECRET = "wrong-secret";
    expect(() => decryptSecret(encrypted)).toThrow();

    delete process.env.APP_SECRET;
    expect(() => decryptSecret(encrypted)).toThrow(/APP_SECRET/);
  });
});

describe("auth (Web Crypto HMAC-SHA256 Operator PIN)", () => {
  beforeEach(() => {
    delete process.env.OPERATOR_PIN;
    delete process.env.APP_SECRET;
  });

  afterEach(() => {
    restoreEnv();
  });

  it("disables auth and allows access when OPERATOR_PIN is unset or empty", async () => {
    expect(isAuthEnabled()).toBe(false);
    expect(verifyOperatorPin("anything")).toBe(true);
    expect(await verifyAuthToken(undefined)).toBe(true);

    process.env.OPERATOR_PIN = "   ";
    expect(isAuthEnabled()).toBe(false);
    expect(await verifyAuthToken(null)).toBe(true);
  });

  it("verifies operator PIN and signs/verifies HMAC tokens", async () => {
    process.env.OPERATOR_PIN = "889900";
    process.env.APP_SECRET = "cookie-signing-salt";

    expect(isAuthEnabled()).toBe(true);
    expect(verifyOperatorPin("889900")).toBe(true);
    expect(verifyOperatorPin(" 889900 ")).toBe(true);
    expect(verifyOperatorPin("889901")).toBe(false);
    expect(verifyOperatorPin("8899")).toBe(false);

    const token = await createAuthToken(3600);
    expect(await verifyAuthToken(token)).toBe(true);
    expect(await verifyAuthToken(undefined)).toBe(false);
    expect(await verifyAuthToken("malformed-token")).toBe(false);

    // Tampering with signature invalidates token
    const tamperedSig =
      token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    expect(await verifyAuthToken(tamperedSig)).toBe(false);

    // Rotating OPERATOR_PIN invalidates previously issued tokens
    process.env.OPERATOR_PIN = "112233";
    expect(await verifyAuthToken(token)).toBe(false);
  });

  it("rejects expired tokens", async () => {
    process.env.OPERATOR_PIN = "424242";
    const expiredToken = await createAuthToken(-10);
    expect(await verifyAuthToken(expiredToken)).toBe(false);
  });
});

describe("realtime SSE pub/sub bus", () => {
  const sampleSegment: TranscriptSegment = {
    id: "seg_1",
    sessionId: "sess_alpha",
    seq: 1,
    detectedLang: "id",
    sourceText: "Selamat pagi",
    textId: "Selamat pagi",
    textZhTw: "早安",
    pinyin: "zǎo ān",
    speakerId: "spk_1",
    speakerLabel: "Pembicara 1",
    audioChannel: "mic",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  };

  it("delivers all event types to subscribers of the matching session only", () => {
    const alphaEvents: RealtimeEvent[] = [];
    const betaEvents: RealtimeEvent[] = [];

    const unsubAlpha = subscribeSession("sess_alpha", (ev) =>
      alphaEvents.push(ev)
    );
    const unsubBeta = subscribeSession("sess_beta", (ev) =>
      betaEvents.push(ev)
    );

    expect(realtimeBus.listenerCount("sess_alpha")).toBe(1);
    expect(realtimeBus.listenerCount("sess_beta")).toBe(1);

    emitSegment("sess_alpha", sampleSegment);
    emitSegmentUpdated("sess_alpha", {
      ...sampleSegment,
      textId: "Selamat pagi semuanya",
    });
    emitSegmentDeleted("sess_alpha", sampleSegment.id);
    emitSessionStatus("sess_alpha", {
      status: "ended",
      title: "Sesi Selesai",
      endedAt: "2026-01-01T01:00:00.000Z",
    });

    expect(alphaEvents).toHaveLength(4);
    expect(alphaEvents.map((e) => e.type)).toEqual([
      "segment",
      "segment_updated",
      "segment_deleted",
      "status",
    ]);
    expect(betaEvents).toHaveLength(0);

    unsubAlpha();
    unsubBeta();
    expect(realtimeBus.listenerCount("sess_alpha")).toBe(0);
    expect(realtimeBus.listenerCount("sess_beta")).toBe(0);
  });

  it("stops delivering events after unsubscribe", () => {
    const received: RealtimeEvent[] = [];
    const unsubscribe = subscribeSession("sess_unsub", (ev) =>
      received.push(ev)
    );

    emitSessionStatus("sess_unsub", { status: "live" });
    expect(received).toHaveLength(1);

    unsubscribe();
    emitSessionStatus("sess_unsub", { status: "ended", deleted: true });
    expect(received).toHaveLength(1);
    expect(realtimeBus.listenerCount("sess_unsub")).toBe(0);
  });
});

describe("settings vadRmsThreshold clamping", () => {
  it("falls back to default 0.015 for empty or invalid inputs", () => {
    expect(parseVadRmsThreshold(undefined)).toBe(DEFAULT_VAD_RMS_THRESHOLD);
    expect(parseVadRmsThreshold("")).toBe(DEFAULT_VAD_RMS_THRESHOLD);
    expect(parseVadRmsThreshold("not-a-number")).toBe(
      DEFAULT_VAD_RMS_THRESHOLD
    );
    expect(parseVadRmsThreshold(Number.NaN)).toBe(DEFAULT_VAD_RMS_THRESHOLD);
  });

  it("clamps values into [0.002, 0.15]", () => {
    expect(parseVadRmsThreshold(0)).toBe(MIN_VAD_RMS_THRESHOLD);
    expect(parseVadRmsThreshold(-0.5)).toBe(MIN_VAD_RMS_THRESHOLD);
    expect(parseVadRmsThreshold("0.0005")).toBe(MIN_VAD_RMS_THRESHOLD);
    expect(parseVadRmsThreshold(0.025)).toBe(0.025);
    expect(parseVadRmsThreshold("0.0425")).toBe(0.0425);
    expect(parseVadRmsThreshold(0.5)).toBe(MAX_VAD_RMS_THRESHOLD);
    expect(parseVadRmsThreshold("1.2")).toBe(MAX_VAD_RMS_THRESHOLD);
  });

  it("exposes clamped vadRmsThreshold in toPublicAppConfig", () => {
    const pub = toPublicAppConfig({
      aiProvider: "gemini",
      geminiApiKey: "AIzaSy1234567890",
      geminiModel: "gemini-2.5-flash",
      openrouterApiKey: "",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaApiKey: "",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      vadSilenceMs: 900,
      vadMaxChunkMs: 7000,
      vadRmsThreshold: 0.99,
    });

    expect(pub.vadRmsThreshold).toBe(MAX_VAD_RMS_THRESHOLD);

    const pubDefault = toPublicAppConfig({
      aiProvider: "gemini",
      geminiApiKey: "",
      geminiModel: "gemini-2.5-flash",
      openrouterApiKey: "",
      openrouterModel: "google/gemini-2.5-flash",
      nvidiaApiKey: "",
      nvidiaModel: "meta/llama-3.3-70b-instruct",
      vadSilenceMs: 900,
      vadMaxChunkMs: 7000,
    });

    expect(pubDefault.vadRmsThreshold).toBe(DEFAULT_VAD_RMS_THRESHOLD);
  });
});
