import { type AppConfig, getAppConfig } from "@/lib/settings";
import { GeminiProvider } from "./gemini-provider";
import { NvidiaProvider } from "./nvidia-provider";
import { OpenRouterProvider } from "./openrouter-provider";
import type { AIProvider } from "./types";

export * from "./types";
export {
  buildMinutesPrompt,
  buildTranscribeSystemInstruction,
  buildTranscribeTranslatePrompt,
  buildTranscribeUserPrompt,
  parseJsonFromLLM,
} from "./prompts";
export { GeminiProvider, supportsZeroThinking } from "./gemini-provider";
export { NvidiaProvider } from "./nvidia-provider";
export { OpenRouterProvider } from "./openrouter-provider";
export { fetchProviderModels, type ProviderModelInfo } from "./models";

export async function getAIProvider(
  override?: Partial<AppConfig>
): Promise<AIProvider> {
  const base = await getAppConfig();

  const merged: AppConfig = {
    aiProvider: override?.aiProvider ?? base.aiProvider,
    geminiApiKey:
      override?.geminiApiKey && override.geminiApiKey.trim()
        ? override.geminiApiKey.trim()
        : base.geminiApiKey,
    geminiModel:
      override?.geminiModel && override.geminiModel.trim()
        ? override.geminiModel.trim()
        : base.geminiModel,
    openrouterApiKey:
      override?.openrouterApiKey && override.openrouterApiKey.trim()
        ? override.openrouterApiKey.trim()
        : base.openrouterApiKey,
    openrouterModel:
      override?.openrouterModel && override.openrouterModel.trim()
        ? override.openrouterModel.trim()
        : base.openrouterModel,
    nvidiaApiKey:
      override?.nvidiaApiKey && override.nvidiaApiKey.trim()
        ? override.nvidiaApiKey.trim()
        : base.nvidiaApiKey,
    nvidiaModel:
      override?.nvidiaModel && override.nvidiaModel.trim()
        ? override.nvidiaModel.trim()
        : base.nvidiaModel,
    vadSilenceMs: override?.vadSilenceMs ?? base.vadSilenceMs,
    vadMaxChunkMs: override?.vadMaxChunkMs ?? base.vadMaxChunkMs,
  };

  if (merged.aiProvider === "openrouter") {
    return new OpenRouterProvider({
      apiKey: merged.openrouterApiKey,
      model: merged.openrouterModel,
    });
  }

  if (merged.aiProvider === "nvidia") {
    return new NvidiaProvider({
      apiKey: merged.nvidiaApiKey,
      model: merged.nvidiaModel,
    });
  }

  return new GeminiProvider({
    apiKey: merged.geminiApiKey,
    model: merged.geminiModel,
  });
}
