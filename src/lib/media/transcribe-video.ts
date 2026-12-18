import { readFile } from "node:fs/promises";
import path from "node:path";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureGlossarySeeded } from "@/db/ensure-glossary";
import {
  meetingMinutes,
  sessions,
  transcriptSegments,
  type SessionMode,
  type SpeakerProfile,
  type TranslationDirection,
} from "@/db/schema";
import { getAIProvider } from "@/lib/ai";
import type {
  AIProvider,
  BilingualMinutesResult,
  ContextSegment,
  GenerateMinutesSegment,
  GlossaryItemForPrompt,
  TranscribeTranslateResult,
} from "@/lib/ai/types";
import { getCachedActiveGlossary, invalidateSessionCache } from "@/lib/cache";
import { buildMinutesMarkdown } from "@/lib/export/markdown";
import { createId, createRoomCode } from "@/lib/id";
import { getAppConfig, type AppConfig } from "@/lib/settings";
import { mergeDetectedSpeaker } from "@/lib/speakers";
import { ElevenLabsSttProvider } from "@/lib/stt/elevenlabs-stt";
import { GoogleChirpSttProvider } from "@/lib/stt/google-chirp-stt";
import { GroqWhisperSttProvider } from "@/lib/stt/groq-whisper-stt";
import {
  extractAndChunkAudio,
  formatMediaTimestamp,
} from "./audio-pipeline";
import {
  createMediaJobDir,
  deleteMediaJob,
  getMediaJobDir,
  loadMediaJobManifest,
  safeRemoveFile,
  saveMediaJobManifest,
  type MediaJobManifest,
} from "./job-store";
import {
  downloadGoogleDriveMedia,
  downloadYouTubeAudio,
  parseMediaUrl,
  saveUploadedMediaFile,
  type DownloadedMediaInfo,
  type MediaSourceKind,
} from "./sources";

export type MediaPipelineStage =
  | "ingesting"
  | "extracting"
  | "transcribing"
  | "summarizing"
  | "done";

export interface MediaSegmentEventPayload {
  id: string;
  seq: number;
  timestamp: string;
  detectedLang: string;
  sourceText: string;
  textId: string;
  textZhTw: string;
  pinyin: string;
  speakerId: string;
  speakerLabel: string;
}

export type MediaPipelineEvent =
  | {
      type: "progress";
      stage: MediaPipelineStage;
      progress: number;
      message: string;
      chunkIndex?: number;
      totalChunks?: number;
      jobId?: string;
    }
  | {
      type: "metadata";
      jobId: string;
      title: string;
      sourceKind: MediaSourceKind;
      sourceLabel: string;
      durationSec: number;
      totalChunks: number;
      resumedFromChunk?: number;
      sessionId: string;
      roomCode: string;
    }
  | {
      type: "segment";
      segment: MediaSegmentEventPayload;
    }
  | {
      type: "done";
      jobId: string;
      sessionId: string;
      roomCode: string;
      title: string;
      durationSec: number;
      segmentCount: number;
      minutes: {
        summaryId: string;
        summaryZhTw: string;
        keyPoints: Array<{ id: string; zhTw: string }>;
        decisions: Array<{ id: string; zhTw: string }>;
        actionItems: Array<{
          taskId: string;
          taskZhTw: string;
          pic: string;
          deadline: string;
        }>;
        rawMarkdown: string;
      };
    };

export interface ProcessMediaInput {
  resumeJobId?: string;
  file?: File;
  url?: string;
  title?: string;
  mode: SessionMode;
  direction: TranslationDirection;
  contextNotes?: string;
  includePinyin?: boolean;
  signal?: AbortSignal;
  onEvent: (event: MediaPipelineEvent) => void;
}

const LONG_VIDEO_SEGMENT_THRESHOLD = 120;
const LONG_VIDEO_BATCH_SIZE = 100;
const MAX_CHUNK_TRANSCRIBE_ATTEMPTS = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withDbRetry<T>(
  op: () => Promise<T>,
  maxAttempts = 4
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await op();
    } catch (err) {
      lastErr = err;
      const errObj = err as {
        code?: string;
        cause?: { code?: string };
        message?: string;
      };
      const pgCode = errObj?.code || errObj?.cause?.code || "";
      if (pgCode === "23505" || pgCode === "23503" || pgCode === "22P02") {
        throw err;
      }
      if (attempt < maxAttempts) {
        await sleep(500 * Math.pow(2, attempt - 1));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function createMediaSession(params: {
  title: string;
  mode: SessionMode;
  direction: TranslationDirection;
  contextNotes: string;
}) {
  const db = getDb();
  const id = createId("ses");

  for (let attempt = 0; attempt < 5; attempt++) {
    const roomCode = createRoomCode();
    try {
      const [inserted] = await withDbRetry(() =>
        db
          .insert(sessions)
          .values({
            id,
            roomCode,
            title: params.title.slice(0, 200),
            mode: params.mode,
            direction: params.direction,
            status: "live",
            contextNotes: params.contextNotes.slice(0, 4000),
          })
          .returning()
      );
      return inserted;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (attempt === 4 || !msg.toLowerCase().includes("unique")) {
        throw err;
      }
    }
  }

  throw new Error("Gagal membuat sesi untuk transkrip video.");
}

async function transcribeAudioChunk(params: {
  audioBase64: string;
  mimeType: string;
  direction: TranslationDirection;
  mode: SessionMode;
  contextNotes: string;
  glossary: GlossaryItemForPrompt[];
  recentSegments: ContextSegment[];
  includePinyin: boolean;
  knownSpeakers: SpeakerProfile[];
  appConfig: AppConfig;
  provider: AIProvider;
}): Promise<{
  result: TranscribeTranslateResult;
  sttTranscript: string;
}> {
  const {
    audioBase64,
    mimeType,
    direction,
    mode,
    contextNotes,
    glossary,
    recentSegments,
    includePinyin,
    knownSpeakers,
    appConfig,
    provider,
  } = params;

  const activeSttMode = appConfig.sttProvider ?? "ai_provider";
  const isElevenLabs =
    (activeSttMode === "elevenlabs" || activeSttMode === "elevenlabs_wss") &&
    Boolean(appConfig.elevenlabsApiKey?.trim());
  const isGoogleChirp =
    (activeSttMode === "google_chirp_http" ||
      activeSttMode === "google_chirp_grpc") &&
    Boolean(
      appConfig.googleCloudCredentialsJson?.trim() ||
        process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()
    );
  const isGroqWhisper =
    activeSttMode === "groq_whisper" && Boolean(appConfig.groqApiKey?.trim());

  if (isElevenLabs) {
    const stt = new ElevenLabsSttProvider({
      apiKey: appConfig.elevenlabsApiKey,
      model: appConfig.elevenlabsModel,
    });
    const sttResult = await stt.transcribe({
      audioBase64,
      mimeType,
      direction,
      glossary,
      diarize: true,
      useKeyterms: Boolean(appConfig.elevenlabsUseKeyterms),
    });

    if (!sttResult.isSpeech || !sttResult.text.trim()) {
      return {
        sttTranscript: "",
        result: {
          isSpeech: false,
          detectedLang: sttResult.detectedLang,
          sourceText: "",
          textId: "",
          textZhTw: "",
          pinyin: "",
          speakerId: "spk_1",
          speakerLabel: "Pembicara 1",
          speakerVoiceHint: "",
        },
      };
    }

    const sttTranscript = sttResult.text.trim();
    const result = await provider.transcribeAndTranslate({
      sttTranscript,
      sttDetectedLang: sttResult.languageCode,
      sttSpeakerHint: sttResult.speakerId,
      direction,
      mode,
      contextNotes,
      glossary,
      recentSegments,
      includePinyin,
      audioChannel: "unknown",
      knownSpeakers,
      pinnedSpeaker: null,
      maxOutputTokens: 4096,
    });
    return { result, sttTranscript };
  }

  if (isGoogleChirp) {
    const chirp = new GoogleChirpSttProvider({
      projectId: appConfig.googleCloudProjectId,
      location: appConfig.googleCloudLocation,
      model: appConfig.googleCloudModel,
      credentialsJson: appConfig.googleCloudCredentialsJson,
    });
    const chirpResult = await chirp.transcribe({
      audioBase64,
      direction,
      glossary,
      usePhraseSet: appConfig.googleChirpUsePhraseSet ?? true,
    });

    if (!chirpResult.isSpeech || !chirpResult.text.trim()) {
      return {
        sttTranscript: "",
        result: {
          isSpeech: false,
          detectedLang: chirpResult.detectedLang,
          sourceText: "",
          textId: "",
          textZhTw: "",
          pinyin: "",
          speakerId: "spk_1",
          speakerLabel: "Pembicara 1",
          speakerVoiceHint: "",
        },
      };
    }

    const sttTranscript = chirpResult.text.trim();
    const result = await provider.transcribeAndTranslate({
      sttTranscript,
      sttDetectedLang: chirpResult.languageCode,
      direction,
      mode,
      contextNotes,
      glossary,
      recentSegments,
      includePinyin,
      audioChannel: "unknown",
      knownSpeakers,
      pinnedSpeaker: null,
      maxOutputTokens: 4096,
    });
    return { result, sttTranscript };
  }

  if (isGroqWhisper) {
    const groq = new GroqWhisperSttProvider({
      apiKey: appConfig.groqApiKey,
      model: appConfig.groqModel,
    });
    const groqResult = await groq.transcribe({
      audioBase64,
      mimeType,
      direction,
      glossary,
    });

    if (!groqResult.isSpeech || !groqResult.text.trim()) {
      return {
        sttTranscript: "",
        result: {
          isSpeech: false,
          detectedLang: groqResult.detectedLang,
          sourceText: "",
          textId: "",
          textZhTw: "",
          pinyin: "",
          speakerId: "spk_1",
          speakerLabel: "Pembicara 1",
          speakerVoiceHint: "",
        },
      };
    }

    const sttTranscript = groqResult.text.trim();
    const result = await provider.transcribeAndTranslate({
      sttTranscript,
      sttDetectedLang: groqResult.languageCode,
      direction,
      mode,
      contextNotes,
      glossary,
      recentSegments,
      includePinyin,
      audioChannel: "unknown",
      knownSpeakers,
      pinnedSpeaker: null,
      maxOutputTokens: 4096,
    });
    return { result, sttTranscript };
  }

  // Fallback: direct multimodal audio to AI Provider (Gemini / OpenRouter)
  const result = await provider.transcribeAndTranslate({
    audioBase64,
    mimeType,
    direction,
    mode,
    contextNotes,
    glossary,
    recentSegments,
    includePinyin,
    audioChannel: "unknown",
    knownSpeakers,
    pinnedSpeaker: null,
    maxOutputTokens: 4096,
  });

  return {
    result,
    sttTranscript: result.sourceText?.trim() ?? "",
  };
}

async function generateSummaryWithChunking(params: {
  provider: AIProvider;
  title: string;
  mode: SessionMode;
  contextNotes: string;
  segments: GenerateMinutesSegment[];
  glossary: GlossaryItemForPrompt[];
}): Promise<BilingualMinutesResult> {
  const { provider, title, mode, contextNotes, segments, glossary } = params;

  if (segments.length <= LONG_VIDEO_SEGMENT_THRESHOLD) {
    return provider.generateMinutes({
      title,
      mode,
      contextNotes,
      segments,
      glossary,
    });
  }

  const batches: GenerateMinutesSegment[][] = [];
  for (let i = 0; i < segments.length; i += LONG_VIDEO_BATCH_SIZE) {
    batches.push(segments.slice(i, i + LONG_VIDEO_BATCH_SIZE));
  }

  const synthSegments: GenerateMinutesSegment[] = [];
  let seq = 1;

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    const partResult = await provider.generateMinutes({
      title: `${title} (Bagian ${i + 1}/${batches.length})`,
      mode,
      contextNotes,
      segments: batch,
      glossary,
    });
    const startedAt = batch[0]?.createdAt ?? new Date().toISOString();
    const labelId = `Bagian ${i + 1}/${batches.length}`;
    const labelZh = `第 ${i + 1}/${batches.length} 部分`;

    if (partResult.summaryId || partResult.summaryZhTw) {
      synthSegments.push({
        seq: seq++,
        textId: `[Ringkasan ${labelId}] ${partResult.summaryId}`,
        textZhTw: `[${labelZh}摘要] ${partResult.summaryZhTw}`,
        pinyin: "",
        createdAt: startedAt,
      });
    }
    for (const kp of partResult.keyPoints) {
      synthSegments.push({
        seq: seq++,
        textId: `[Poin Utama ${labelId}] ${kp.id}`,
        textZhTw: `[${labelZh}重點] ${kp.zhTw}`,
        pinyin: "",
        createdAt: startedAt,
      });
    }
    for (const dec of partResult.decisions) {
      synthSegments.push({
        seq: seq++,
        textId: `[Keputusan ${labelId}] ${dec.id}`,
        textZhTw: `[${labelZh}決議] ${dec.zhTw}`,
        pinyin: "",
        createdAt: startedAt,
      });
    }
    for (const act of partResult.actionItems) {
      synthSegments.push({
        seq: seq++,
        textId: `[Tindak Lanjut ${labelId}] ${act.taskId} (PIC: ${act.pic || "-"}, Tenggat: ${act.deadline || "-"})`,
        textZhTw: `[${labelZh}待辦] ${act.taskZhTw}（負責人：${act.pic || "-"}，期限：${act.deadline || "-"}）`,
        pinyin: "",
        createdAt: startedAt,
      });
    }
  }

  return provider.generateMinutes({
    title,
    mode,
    contextNotes: [
      contextNotes.trim(),
      `Catatan sintesis: Gabungkan ringkasan dari ${batches.length} bagian video panjang (${segments.length} segmen) menjadi satu ringkasan dwibahasa yang utuh dan terstruktur.`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    segments: synthSegments,
    glossary,
  });
}

function extractTimestampFromText(text: string): string {
  const match = text.match(/^\[(\d{2}:\d{2}(?::\d{2})?)\]/);
  return match?.[1] ?? "00:00";
}

export async function processVideoTranscribeAndSummarize(
  input: ProcessMediaInput
): Promise<void> {
  const { onEvent, signal } = input;

  await ensureGlossarySeeded();
  const [appConfig, activeGlossary] = await Promise.all([
    getAppConfig(),
    getCachedActiveGlossary(),
  ]);
  const provider = await getAIProvider(appConfig);
  const db = getDb();

  let manifest: MediaJobManifest | null = null;
  let workDir = "";
  let session: typeof sessions.$inferSelect | null = null;
  let knownSpeakers: SpeakerProfile[] = [];
  const recentSegments: ContextSegment[] = [];
  const savedSegments: Array<typeof transcriptSegments.$inferSelect> = [];

  try {
    if (input.resumeJobId) {
      // ===== RESUME PATH: skip download & FFmpeg extraction completely =====
      const loaded = await loadMediaJobManifest(input.resumeJobId);
      if (!loaded) {
        throw new Error(
          "Data pekerjaan yang ingin dilanjutkan tidak ditemukan atau sudah kedaluwarsa. Silakan mulai ulang."
        );
      }

      workDir = getMediaJobDir(loaded.jobId);
      const [existingSession] = await withDbRetry(() =>
        db
          .select()
          .from(sessions)
          .where(eq(sessions.id, loaded.sessionId))
          .limit(1)
      );
      if (!existingSession) {
        await deleteMediaJob(loaded.jobId);
        throw new Error(
          "Sesi untuk pekerjaan ini sudah dihapus dari database. Silakan mulai proses baru."
        );
      }

      const existingSegments = await withDbRetry(() =>
        db
          .select()
          .from(transcriptSegments)
          .where(eq(transcriptSegments.sessionId, existingSession.id))
          .orderBy(asc(transcriptSegments.seq))
      );

      session = existingSession;
      manifest = {
        ...loaded,
        lastSeq:
          existingSegments.length > 0
            ? existingSegments[existingSegments.length - 1].seq
            : loaded.lastSeq,
        status:
          loaded.nextChunkIndex >= loaded.totalChunks
            ? "summarizing"
            : "transcribing",
        lastError: undefined,
      };
      await saveMediaJobManifest(manifest);

      knownSpeakers = Array.isArray(existingSession.speakers)
        ? existingSession.speakers
        : [];

      for (const seg of existingSegments) {
        savedSegments.push(seg);
        recentSegments.push({
          detectedLang: seg.detectedLang,
          textId: seg.textId,
          textZhTw: seg.textZhTw,
          speakerId: seg.speakerId,
          speakerLabel: seg.speakerLabel,
        });
      }

      onEvent({
        type: "metadata",
        jobId: manifest.jobId,
        title: manifest.title,
        sourceKind: manifest.sourceKind,
        sourceLabel: manifest.sourceLabel,
        durationSec: manifest.durationSec,
        totalChunks: manifest.totalChunks,
        resumedFromChunk: manifest.nextChunkIndex + 1,
        sessionId: session.id,
        roomCode: session.roomCode,
      });

      // Stream previously saved segments so UI has the complete transcript view
      for (const seg of existingSegments) {
        onEvent({
          type: "segment",
          segment: {
            id: seg.id,
            seq: seg.seq,
            timestamp: extractTimestampFromText(seg.textId || seg.textZhTw),
            detectedLang: seg.detectedLang,
            sourceText: seg.sourceText,
            textId: seg.textId,
            textZhTw: seg.textZhTw,
            pinyin: seg.pinyin,
            speakerId: seg.speakerId,
            speakerLabel: seg.speakerLabel,
          },
        });
      }

      onEvent({
        type: "progress",
        stage:
          manifest.nextChunkIndex >= manifest.totalChunks
            ? "summarizing"
            : "transcribing",
        progress:
          manifest.nextChunkIndex >= manifest.totalChunks
            ? 85
            : 28 +
              Math.round(
                (manifest.nextChunkIndex / Math.max(1, manifest.totalChunks)) *
                  52
              ),
        message:
          manifest.nextChunkIndex >= manifest.totalChunks
            ? `Semua ${manifest.totalChunks} segmen sudah ditranskripsi. Melanjutkan ke ringkasan AI...`
            : `Melanjutkan transkripsi dari segmen ${manifest.nextChunkIndex + 1} dari ${manifest.totalChunks} (melewati ${manifest.nextChunkIndex} segmen yang sudah selesai)...`,
        chunkIndex: Math.min(manifest.nextChunkIndex + 1, manifest.totalChunks),
        totalChunks: manifest.totalChunks,
        jobId: manifest.jobId,
      });
    } else {
      // ===== FRESH RUN PATH: ingest + FFmpeg extract + create persistent job =====
      const jobId = createId("job");
      workDir = await createMediaJobDir(jobId);

      onEvent({
        type: "progress",
        stage: "ingesting",
        progress: 5,
        message: input.file
          ? `Menyiapkan file "${input.file.name}"...`
          : "Memvalidasi dan mengunduh media dari link...",
        jobId,
      });

      let mediaInfo: DownloadedMediaInfo;

      if (input.file) {
        mediaInfo = await saveUploadedMediaFile(input.file, workDir);
      } else if (input.url) {
        const parsed = parseMediaUrl(input.url);
        if (!parsed) {
          await deleteMediaJob(jobId);
          throw new Error(
            "Link tidak valid. Saat ini mendukung link YouTube (youtube.com / youtu.be) dan Google Drive (drive.google.com)."
          );
        }
        if (parsed.kind === "youtube") {
          mediaInfo = await downloadYouTubeAudio(parsed, workDir, {
            signal,
            onProgress: (message) =>
              onEvent({
                type: "progress",
                stage: "ingesting",
                progress: 12,
                message,
                jobId,
              }),
          });
        } else {
          mediaInfo = await downloadGoogleDriveMedia(parsed, workDir, {
            signal,
            onProgress: (message) =>
              onEvent({
                type: "progress",
                stage: "ingesting",
                progress: 12,
                message,
                jobId,
              }),
          });
        }
      } else {
        await deleteMediaJob(jobId);
        throw new Error(
          "Harap unggah file video atau masukkan link YouTube / Google Drive."
        );
      }

      if (signal?.aborted) {
        await deleteMediaJob(jobId);
        throw new Error("Proses dibatalkan oleh pengguna.");
      }

      // Stage 2: Extract & chunk audio via FFmpeg
      onEvent({
        type: "progress",
        stage: "extracting",
        progress: 22,
        message: "Mengekstrak trek audio dan memecah segmen dengan FFmpeg...",
        jobId,
      });

      const { chunks, durationSec } = await extractAndChunkAudio(
        mediaInfo.filePath,
        workDir,
        { signal }
      );

      // Delete the large original video/audio file now that lightweight MP3 chunks are ready
      await safeRemoveFile(mediaInfo.filePath);

      const finalTitle = input.title?.trim() || mediaInfo.title;
      const sourceNote =
        mediaInfo.sourceKind === "youtube"
          ? `Sumber: YouTube (${mediaInfo.sourceLabel})`
          : mediaInfo.sourceKind === "google_drive"
            ? `Sumber: Google Drive (${mediaInfo.sourceLabel})`
            : `Sumber: Upload Video (${mediaInfo.sourceLabel})`;

      const combinedContextNotes = [
        sourceNote,
        input.contextNotes?.trim() || "",
      ]
        .filter(Boolean)
        .join("\n\n");

      session = await createMediaSession({
        title: finalTitle,
        mode: input.mode,
        direction: input.direction,
        contextNotes: combinedContextNotes,
      });

      const nowIso = new Date().toISOString();
      manifest = {
        jobId,
        sessionId: session.id,
        roomCode: session.roomCode,
        title: session.title,
        sourceKind: mediaInfo.sourceKind,
        sourceLabel: mediaInfo.sourceLabel,
        mode: input.mode,
        direction: input.direction,
        contextNotes: combinedContextNotes,
        includePinyin: input.includePinyin ?? true,
        durationSec: durationSec || mediaInfo.durationSec || 0,
        totalChunks: chunks.length,
        nextChunkIndex: 0,
        lastSeq: 0,
        status: "transcribing",
        chunks: chunks.map((c) => ({
          index: c.index,
          filename: path.basename(c.filePath),
          startSec: c.startSec,
          endSec: c.endSec,
          sizeBytes: c.sizeBytes,
          mimeType: c.mimeType,
        })),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveMediaJobManifest(manifest);

      onEvent({
        type: "metadata",
        jobId: manifest.jobId,
        title: session.title,
        sourceKind: mediaInfo.sourceKind,
        sourceLabel: mediaInfo.sourceLabel,
        durationSec: manifest.durationSec,
        totalChunks: chunks.length,
        sessionId: session.id,
        roomCode: session.roomCode,
      });
    }

    // ===== Stage 3: Transcribe & Translate remaining chunks =====
    let seq = manifest.lastSeq;
    const totalChunks = manifest.chunks.length;

    for (let i = manifest.nextChunkIndex; i < totalChunks; i++) {
      if (signal?.aborted) {
        throw new Error("Proses dijeda oleh pengguna.");
      }

      const chunk = manifest.chunks[i];
      const chunkPath = path.join(workDir, chunk.filename);
      const timestamp = formatMediaTimestamp(chunk.startSec);
      const pct = 28 + Math.round(((i + 0.2) / totalChunks) * 52);

      onEvent({
        type: "progress",
        stage: "transcribing",
        progress: Math.min(80, pct),
        message: `Mentranskripsi segmen ${i + 1} dari ${totalChunks} (${timestamp})...`,
        chunkIndex: i + 1,
        totalChunks,
        jobId: manifest.jobId,
      });

      const audioBuffer = await readFile(chunkPath);
      const audioBase64 = audioBuffer.toString("base64");

      let chunkTranscribed: {
        result: TranscribeTranslateResult;
        sttTranscript: string;
      } | null = null;
      let lastChunkErr: unknown;

      for (let attempt = 1; attempt <= MAX_CHUNK_TRANSCRIBE_ATTEMPTS; attempt++) {
        if (signal?.aborted) {
          throw new Error("Proses dijeda oleh pengguna.");
        }
        try {
          chunkTranscribed = await transcribeAudioChunk({
            audioBase64,
            mimeType: chunk.mimeType,
            direction: manifest.direction,
            mode: manifest.mode,
            contextNotes: manifest.contextNotes,
            glossary: activeGlossary,
            recentSegments: recentSegments.slice(-5),
            includePinyin: manifest.includePinyin,
            knownSpeakers,
            appConfig,
            provider,
          });
          break;
        } catch (err) {
          lastChunkErr = err;
          if (signal?.aborted) throw err;
          if (attempt < MAX_CHUNK_TRANSCRIBE_ATTEMPTS) {
            onEvent({
              type: "progress",
              stage: "transcribing",
              progress: Math.min(80, pct),
              message: `Segmen ${i + 1}/${totalChunks} mengalami gangguan, mencoba ulang (${attempt}/${MAX_CHUNK_TRANSCRIBE_ATTEMPTS - 1})...`,
              chunkIndex: i + 1,
              totalChunks,
              jobId: manifest.jobId,
            });
            await sleep(2000 * attempt);
          }
        }
      }

      if (!chunkTranscribed) {
        throw lastChunkErr instanceof Error
          ? lastChunkErr
          : new Error(`Gagal mentranskripsi segmen ${i + 1}.`);
      }

      const { result, sttTranscript } = chunkTranscribed;
      const textId = result.textId?.trim() ?? "";
      const textZhTw = result.textZhTw?.trim() ?? "";

      if (result.isSpeech && (textId || textZhTw)) {
        const mergedSpeaker = mergeDetectedSpeaker(knownSpeakers, {
          speakerId: result.speakerId || "spk_1",
          speakerLabel: result.speakerLabel || "Pembicara 1",
          voiceHint: result.speakerVoiceHint || "",
          channel: "unknown",
        });
        if (mergedSpeaker.changed) {
          knownSpeakers = mergedSpeaker.speakers;
        }

        seq += 1;
        const segmentId = createId("seg");
        const [inserted] = await withDbRetry(() =>
          db
            .insert(transcriptSegments)
            .values({
              id: segmentId,
              sessionId: session!.id,
              seq,
              detectedLang: result.detectedLang ?? "id",
              sourceText:
                sttTranscript ||
                result.sourceText?.trim() ||
                textId ||
                textZhTw,
              textId: `[${timestamp}] ${textId}`.trim(),
              textZhTw: `[${timestamp}] ${textZhTw}`.trim(),
              pinyin: manifest!.includePinyin ? result.pinyin?.trim() ?? "" : "",
              speakerId: mergedSpeaker.speaker.id,
              speakerLabel: mergedSpeaker.speaker.label,
              audioChannel: "unknown",
            })
            .onConflictDoUpdate({
              target: [transcriptSegments.sessionId, transcriptSegments.seq],
              set: {
                detectedLang: result.detectedLang ?? "id",
                sourceText:
                  sttTranscript ||
                  result.sourceText?.trim() ||
                  textId ||
                  textZhTw,
                textId: `[${timestamp}] ${textId}`.trim(),
                textZhTw: `[${timestamp}] ${textZhTw}`.trim(),
                pinyin: manifest!.includePinyin
                  ? result.pinyin?.trim() ?? ""
                  : "",
                speakerId: mergedSpeaker.speaker.id,
                speakerLabel: mergedSpeaker.speaker.label,
              },
            })
            .returning()
        );

        savedSegments.push(inserted);
        recentSegments.push({
          detectedLang: inserted.detectedLang,
          textId: inserted.textId,
          textZhTw: inserted.textZhTw,
          speakerId: inserted.speakerId,
          speakerLabel: inserted.speakerLabel,
        });

        onEvent({
          type: "segment",
          segment: {
            id: inserted.id,
            seq: inserted.seq,
            timestamp,
            detectedLang: inserted.detectedLang,
            sourceText: inserted.sourceText,
            textId: inserted.textId,
            textZhTw: inserted.textZhTw,
            pinyin: inserted.pinyin,
            speakerId: inserted.speakerId,
            speakerLabel: inserted.speakerLabel,
          },
        });
      }

      // Checkpoint progress to disk immediately after each chunk succeeds!
      manifest.nextChunkIndex = i + 1;
      manifest.lastSeq = seq;
      await saveMediaJobManifest(manifest);
    }

    if (knownSpeakers.length > 0) {
      await withDbRetry(() =>
        db
          .update(sessions)
          .set({ speakers: knownSpeakers })
          .where(eq(sessions.id, session!.id))
      );
    }

    if (savedSegments.length === 0) {
      await withDbRetry(() =>
        db
          .update(sessions)
          .set({ status: "ended", endedAt: new Date() })
          .where(eq(sessions.id, session!.id))
      );
      invalidateSessionCache(session.id);
      await deleteMediaJob(manifest.jobId);
      throw new Error(
        "Tidak ada ucapan yang terdeteksi pada audio video ini."
      );
    }

    // ===== Stage 4: Summarize & generate bilingual minutes =====
    manifest.status = "summarizing";
    await saveMediaJobManifest(manifest);

    onEvent({
      type: "progress",
      stage: "summarizing",
      progress: 86,
      message: "Menyusun ringkasan dan notulensi dwibahasa dengan AI...",
      jobId: manifest.jobId,
    });

    const generated = await generateSummaryWithChunking({
      provider,
      title: session.title,
      mode: session.mode,
      contextNotes: manifest.contextNotes,
      segments: savedSegments.map((seg) => ({
        seq: seg.seq,
        textId: seg.textId,
        textZhTw: seg.textZhTw,
        pinyin: seg.pinyin,
        speakerLabel: seg.speakerLabel,
        createdAt: seg.createdAt.toISOString(),
      })),
      glossary: activeGlossary,
    });

    const endedAt = new Date();
    const rawMarkdown = buildMinutesMarkdown({
      title: session.title,
      roomCode: session.roomCode,
      mode: session.mode,
      createdAt: session.createdAt,
      endedAt,
      contextNotes: manifest.contextNotes,
      summaryId: generated.summaryId,
      summaryZhTw: generated.summaryZhTw,
      keyPoints: generated.keyPoints,
      decisions: generated.decisions,
      actionItems: generated.actionItems,
      segments: savedSegments.map((seg) => ({
        seq: seg.seq,
        detectedLang: seg.detectedLang,
        textId: seg.textId,
        textZhTw: seg.textZhTw,
        pinyin: seg.pinyin,
        speakerLabel: seg.speakerLabel,
        createdAt: seg.createdAt,
      })),
    });

    await withDbRetry(() =>
      db
        .insert(meetingMinutes)
        .values({
          id: createId("min"),
          sessionId: session!.id,
          summaryId: generated.summaryId,
          summaryZhTw: generated.summaryZhTw,
          keyPoints: generated.keyPoints,
          decisions: generated.decisions,
          actionItems: generated.actionItems,
          rawMarkdown,
          updatedAt: endedAt,
        })
        .onConflictDoUpdate({
          target: meetingMinutes.sessionId,
          set: {
            summaryId: generated.summaryId,
            summaryZhTw: generated.summaryZhTw,
            keyPoints: generated.keyPoints,
            decisions: generated.decisions,
            actionItems: generated.actionItems,
            rawMarkdown,
            updatedAt: endedAt,
          },
        })
    );

    await withDbRetry(() =>
      db
        .update(sessions)
        .set({ status: "ended", endedAt })
        .where(eq(sessions.id, session!.id))
    );
    invalidateSessionCache(session.id);

    // Everything succeeded — remove temp audio chunks & job manifest
    await deleteMediaJob(manifest.jobId);

    onEvent({
      type: "progress",
      stage: "done",
      progress: 100,
      message: "Transkripsi dan ringkasan selesai!",
      jobId: manifest.jobId,
    });

    onEvent({
      type: "done",
      jobId: manifest.jobId,
      sessionId: session.id,
      roomCode: session.roomCode,
      title: session.title,
      durationSec: manifest.durationSec,
      segmentCount: savedSegments.length,
      minutes: {
        summaryId: generated.summaryId,
        summaryZhTw: generated.summaryZhTw,
        keyPoints: generated.keyPoints,
        decisions: generated.decisions,
        actionItems: generated.actionItems,
        rawMarkdown,
      },
    });
  } catch (err) {
    // Persist job checkpoint so the user can resume from nextChunkIndex without redownloading or wasting tokens!
    if (manifest) {
      const msg =
        err instanceof Error ? err.message : "Terjadi kesalahan saat memproses.";
      const isPaused = Boolean(signal?.aborted) || /dijeda|dibatalkan/i.test(msg);
      manifest.status = isPaused ? "paused" : "failed";
      manifest.lastError = msg.slice(0, 500);
      await saveMediaJobManifest(manifest).catch(() => {});
      if (knownSpeakers.length > 0 && session) {
        await withDbRetry(() =>
          db
            .update(sessions)
            .set({ speakers: knownSpeakers })
            .where(eq(sessions.id, session!.id))
        ).catch(() => {});
      }
    }
    throw err;
  }
}
