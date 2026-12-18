import http from "node:http";
import path from "node:path";
import dotenv from "dotenv";
import type { protos, v2 } from "@google-cloud/speech";
import { WebSocket, WebSocketServer } from "ws";
import type { TranslationDirection } from "../db/schema";
import { AUTH_COOKIE_NAME, isAuthEnabled, verifyAuthToken } from "../lib/auth";
import { getCachedActiveGlossary } from "../lib/cache";
import { getAppConfig } from "../lib/settings";
import { GoogleChirpSttProvider } from "../lib/stt/google-chirp-stt";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const PORT = Number(process.env.CHIRP_WS_PORT) || 3001;
const STREAM_ROTATION_MS = 270_000; // 4m30s (safely under Google's 305s stream limit)

type ClientMessage =
  | {
      type: "start";
      direction?: TranslationDirection;
      usePhraseSet?: boolean;
      authToken?: string;
    }
  | {
      type: "audio";
      audioBase64: string;
    }
  | {
      type: "commit";
    }
  | {
      type: "stop";
    };

function parseCookieHeader(
  cookieHeader: string | undefined,
  name: string
): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return undefined;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function parseDirection(val: unknown): TranslationDirection {
  if (val === "id-to-zh" || val === "zh-to-id" || val === "auto") return val;
  return "auto";
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        service: "chirp-ws-proxy",
        port: PORT,
      })
    );
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws, req) => {
  const cookieToken = parseCookieHeader(req.headers.cookie, AUTH_COOKIE_NAME);

  let speechClient: v2.SpeechClient | null = null;
  let recognizeStream: ReturnType<v2.SpeechClient["_streamingRecognize"]> | null =
    null;
  let rotationTimer: ReturnType<typeof setTimeout> | null = null;
  let currentDirection: TranslationDirection = "auto";
  let currentUsePhraseSet = true;
  let closed = false;

  const clearRotationTimer = () => {
    if (rotationTimer) {
      clearTimeout(rotationTimer);
      rotationTimer = null;
    }
  };

  const closeGrpcStream = () => {
    clearRotationTimer();
    const stream = recognizeStream;
    recognizeStream = null;
    if (stream) {
      stream.removeAllListeners();
      try {
        stream.end();
      } catch {
        // ignore end errors
      }
    }
  };

  const closeClient = async () => {
    closed = true;
    closeGrpcStream();
    const client = speechClient;
    speechClient = null;
    if (client) {
      try {
        await client.close();
      } catch {
        // ignore close errors
      }
    }
  };

  const openGrpcStream = async (isRotation = false) => {
    if (closed) return;
    closeGrpcStream();

    const [config, glossary] = await Promise.all([
      getAppConfig(),
      getCachedActiveGlossary(),
    ]);

    const provider = new GoogleChirpSttProvider({
      projectId: config.googleCloudProjectId,
      location: config.googleCloudLocation,
      model: config.googleCloudModel,
      credentialsJson: config.googleCloudCredentialsJson,
      useRest: false,
    });

    if (!speechClient) {
      speechClient = provider.createClient();
    }

    const recognizer = provider.getRecognizerPath();
    const streamingConfig = provider.buildStreamingRecognitionConfig({
      direction: currentDirection,
      glossary,
      usePhraseSet: currentUsePhraseSet,
    });

    const stream = speechClient._streamingRecognize();
    recognizeStream = stream;

    stream.on(
      "data",
      (response: protos.google.cloud.speech.v2.IStreamingRecognizeResponse) => {
        if (closed || stream !== recognizeStream) return;
        const results = Array.isArray(response?.results)
          ? response.results
          : [];
        for (const r of results) {
          const text =
            typeof r.alternatives?.[0]?.transcript === "string"
              ? r.alternatives[0].transcript.trim()
              : "";
          if (!text) continue;
          const languageCode =
            typeof r.languageCode === "string" ? r.languageCode : undefined;
          if (r.isFinal) {
            sendJson(ws, { type: "committed", text, languageCode });
          } else {
            sendJson(ws, { type: "partial", text, languageCode });
          }
        }
      }
    );

    stream.on("error", (err: Error) => {
      if (closed || stream !== recognizeStream) return;
      console.error("[chirp-ws-proxy] gRPC stream error:", err.message);
      sendJson(ws, {
        type: "error",
        message: `Google Chirp gRPC error: ${err.message}`,
      });
      closeGrpcStream();
    });

    stream.on("end", () => {
      if (stream === recognizeStream) {
        recognizeStream = null;
      }
    });

    // Initial config request must carry recognizer + streamingConfig
    stream.write({
      recognizer,
      streamingConfig,
    });

    rotationTimer = setTimeout(() => {
      if (closed) return;
      sendJson(ws, { type: "rotated" });
      void openGrpcStream(true).catch((err) => {
        sendJson(ws, {
          type: "error",
          message:
            err instanceof Error
              ? err.message
              : "Gagal merotasi stream Google Chirp.",
        });
      });
    }, STREAM_ROTATION_MS);

    if (!isRotation) {
      sendJson(ws, {
        type: "started",
        model: provider.model,
        location: provider.location,
      });
    }
  };

  ws.on("message", (raw) => {
    void (async () => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        return;
      }

      if (msg.type === "start") {
        if (isAuthEnabled()) {
          const ok =
            (await verifyAuthToken(cookieToken)) ||
            (await verifyAuthToken(msg.authToken));
          if (!ok) {
            sendJson(ws, {
              type: "error",
              message: "Autentikasi operator diperlukan untuk proxy gRPC.",
            });
            ws.close(1008, "Unauthorized");
            return;
          }
        }

        currentDirection = parseDirection(msg.direction);
        currentUsePhraseSet = msg.usePhraseSet !== false;
        try {
          await openGrpcStream(false);
        } catch (err) {
          sendJson(ws, {
            type: "error",
            message:
              err instanceof Error
                ? err.message
                : "Gagal memulai stream Google Chirp gRPC.",
          });
        }
        return;
      }

      if (msg.type === "audio") {
        if (recognizeStream && typeof msg.audioBase64 === "string" && msg.audioBase64) {
          recognizeStream.write({
            audio: Buffer.from(msg.audioBase64, "base64"),
          });
        }
        return;
      }

      if (msg.type === "commit") {
        if (recognizeStream) {
          const finishing = recognizeStream;
          clearRotationTimer();
          recognizeStream = null;
          try {
            finishing.end();
          } catch {
            // ignore
          }
        }
        return;
      }

      if (msg.type === "stop") {
        closeGrpcStream();
        sendJson(ws, { type: "stopped" });
      }
    })();
  });

  ws.on("close", () => {
    void closeClient();
  });

  ws.on("error", () => {
    void closeClient();
  });
});

server.listen(PORT, () => {
  console.log(
    `[chirp-ws-proxy] Listening on http://localhost:${PORT} (WS + /health)`
  );
});
