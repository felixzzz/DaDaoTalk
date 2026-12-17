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
}): Promise<string> {
  const response = await fetch(options.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      "Content-Type": "application/json",
      ...(options.extraHeaders ?? {}),
    },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      temperature: options.temperature,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as OpenAICompatResponse;

  if (!response.ok) {
    const detail =
      data.error?.message ||
      data.detail ||
      `HTTP ${response.status} ${response.statusText}`;
    throw new Error(`${options.providerLabel} error: ${detail}`);
  }

  const text = extractOpenAICompatMessageText(data).trim();
  if (!text) {
    throw new Error(`${options.providerLabel} mengembalikan respons kosong.`);
  }
  return text;
}
