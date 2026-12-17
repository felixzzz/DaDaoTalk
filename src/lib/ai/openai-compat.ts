export interface OpenAICompatContentPart {
  type: string;
  text?: string;
}

export interface OpenAICompatResponse {
  choices?: Array<{
    message?: {
      content?: string | OpenAICompatContentPart[];
    };
  }>;
  error?: {
    message?: string;
  };
  detail?: string;
}

export class OpenAICompatHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "OpenAICompatHttpError";
    this.status = status;
  }
}

const DEFAULT_TIMEOUT_MS = 25_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 500;
const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function detectAudioFormat(mimeType?: string): string {
  if (!mimeType) return "wav";
  const lower = mimeType.toLowerCase();
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mp3") || lower.includes("mpeg")) return "mp3";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("webm")) return "webm";
  if (lower.includes("flac")) return "flac";
  if (lower.includes("m4a") || lower.includes("mp4")) return "m4a";
  return "wav";
}

export function extractOpenAICompatMessageText(
  data: OpenAICompatResponse
): string {
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .filter((part) => part.type === "text" && typeof part.text === "string")
      .map((part) => part.text ?? "")
      .join("\n");
  }
  return "";
}

export async function requestOpenAICompatChatCompletion(options: {
  url: string;
  providerLabel: string;
  apiKey: string;
  model: string;
  messages: Array<{ role: string; content: unknown }>;
  temperature: number;
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  jsonMode?: boolean;
}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS);

  let useJsonMode = Boolean(options.jsonMode);
  let jsonFallbackUsed = false;
  let attempt = 0;

  while (true) {
    const payload: Record<string, unknown> = {
      model: options.model,
      messages: options.messages,
      temperature: options.temperature,
    };

    if (useJsonMode) {
      payload.response_format = { type: "json_object" };
    }

    let response: Response;
    try {
      response = await fetch(options.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json",
          ...(options.extraHeaders ?? {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (attempt < maxRetries) {
        attempt += 1;
        await sleep(baseDelayMs * Math.pow(2, attempt - 1));
        continue;
      }
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      const detail = isTimeout
        ? `Permintaan timeout setelah ${Math.round(timeoutMs / 1000)} detik`
        : err instanceof Error
          ? err.message
          : String(err);
      throw new Error(`${options.providerLabel} error: ${detail}`);
    }

    const data = (await response.json().catch(() => ({}))) as OpenAICompatResponse;

    if (!response.ok) {
      const detail =
        data.error?.message ||
        data.detail ||
        `HTTP ${response.status} ${response.statusText}`;

      // Automatic single fallback retry without response_format if provider returns 400 rejecting it
      if (
        response.status === 400 &&
        useJsonMode &&
        !jsonFallbackUsed &&
        !/\b(input_audio|audio)\b/i.test(detail)
      ) {
        useJsonMode = false;
        jsonFallbackUsed = true;
        continue;
      }

      if (RETRYABLE_HTTP_STATUSES.has(response.status) && attempt < maxRetries) {
        attempt += 1;
        await sleep(baseDelayMs * Math.pow(2, attempt - 1));
        continue;
      }

      throw new OpenAICompatHttpError(
        `${options.providerLabel} error: ${detail}`,
        response.status
      );
    }

    const text = extractOpenAICompatMessageText(data).trim();
    if (!text) {
      throw new Error(`${options.providerLabel} mengembalikan respons kosong.`);
    }
    return text;
  }
}
