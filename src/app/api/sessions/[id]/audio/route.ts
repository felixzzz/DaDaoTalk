import { NextRequest, NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  sessions,
  transcriptSegments,
  type AudioChannelHint,
  type TranslationDirection,
} from "@/db/schema";
import { getAIProvider } from "@/lib/ai";
import {
  getCachedActiveGlossary,
  getCachedSession,
  invalidateSessionCache,
} from "@/lib/cache";
import { createId } from "@/lib/id";
import { emitSegment, emitSpeakersUpdated } from "@/lib/realtime";
import { getAppConfig } from "@/lib/settings";
import { mergeDetectedSpeaker } from "@/lib/speakers";
import { ElevenLabsSttProvider } from "@/lib/stt/elevenlabs-stt";
import { GoogleChirpSttProvider } from "@/lib/stt/google-chirp-stt";
import { GroqWhisperSttProvider } from "@/lib/stt/groq-whisper-stt";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_AUDIO_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_AUDIO_BASE64_LENGTH = 14 * 1024 * 1024; // ~14 MB base64 (~10 MB binary)
const MAX_SEQ_INSERT_ATTEMPTS = 3;

function isUniqueViolationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; cause?: { code?: unknown } };
  return err.code === "23505" || err.cause?.code === "23505";
}

function parseAudioChannel(val: unknown): AudioChannelHint {
  if (val === "mic" || val === "tab" || val === "mixed" || val === "unknown") {
    return val;
  }
  return "unknown";
}

const audioJsonSchema = z
  .object({
    audioBase64: z.string().min(1).optional(),
    mimeType: z.string().trim().min(1).optional().default("audio/wav"),
    manualText: z.string().trim().max(4000).optional(),
    sttTranscript: z.string().trim().max(4000).optional(),
    sttDetectedLang: z.string().trim().max(40).optional(),
    sttSpeakerHint: z.string().trim().max(120).optional(),
    sttSource: z.string().trim().max(40).optional(),
    direction: z.enum(["auto", "id-to-zh", "zh-to-id"]).optional(),
    audioChannel: z.enum(["mic", "tab", "mixed", "unknown"]).optional(),
    includePinyin: z.boolean().optional(),
    pinnedSpeakerId: z.string().trim().max(100).optional(),
    pinnedSpeakerLabel: z.string().trim().max(120).optional(),
  })
  .refine(
    (data) =>
      Boolean(data.audioBase64) ||
      Boolean(data.manualText) ||
      Boolean(data.sttTranscript),
    {
      message: "Audio, hasil STT, atau teks manual wajib disertakan.",
    }
  );

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const startedAt = Date.now();
  try {
    const { id } = await context.params;
    const contentType = request.headers.get("content-type") ?? "";

    let audioBase64: string | undefined;
    let mimeType = "audio/wav";
    let manualText: string | undefined;
    let clientSttTranscript: string | undefined;
    let clientSttDetectedLang: string | undefined;
    let clientSttSpeakerHint: string | undefined;
    let clientSttSource: string | undefined;
    let directionOverride: TranslationDirection | undefined;
    let audioChannel: AudioChannelHint = "unknown";
    let includePinyin = true;
    let pinnedSpeakerId = "";
    let pinnedSpeakerLabel = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const audioFile = formData.get("audio");
      const textField = formData.get("manualText");
      const directionField = formData.get("direction");
      const mimeField = formData.get("mimeType");
      const channelField = formData.get("audioChannel");
      const pinyinField = formData.get("includePinyin");
      const pinnedIdField = formData.get("pinnedSpeakerId");
      const pinnedLabelField = formData.get("pinnedSpeakerLabel");

      if (audioFile instanceof File && audioFile.size > 0) {
        if (audioFile.size > MAX_AUDIO_FILE_BYTES) {
          return NextResponse.json(
            { error: "Ukuran file audio melebihi batas maksimal 10 MB." },
            { status: 413 }
          );
        }
        const arrayBuffer = await audioFile.arrayBuffer();
        audioBase64 = Buffer.from(arrayBuffer).toString("base64");
        mimeType =
          (typeof mimeField === "string" && mimeField.trim()) ||
          audioFile.type ||
          "audio/wav";
      }

      if (typeof textField === "string" && textField.trim().length > 0) {
        manualText = textField.trim();
      }

      if (
        typeof directionField === "string" &&
        (directionField === "auto" ||
          directionField === "id-to-zh" ||
          directionField === "zh-to-id")
      ) {
        directionOverride = directionField;
      }

      audioChannel = parseAudioChannel(channelField);
      if (pinyinField === "false" || pinyinField === "0") {
        includePinyin = false;
      }
      if (typeof pinnedIdField === "string") {
        pinnedSpeakerId = pinnedIdField.trim();
      }
      if (typeof pinnedLabelField === "string") {
        pinnedSpeakerLabel = pinnedLabelField.trim();
      }

      if (!audioBase64 && !manualText) {
        return NextResponse.json(
          { error: "File audio atau teks manual wajib disertakan." },
          { status: 400 }
        );
      }
    } else {
      const body = await request.json().catch(() => null);
      const parsed = audioJsonSchema.safeParse(body);

      if (!parsed.success) {
        return NextResponse.json(
          {
            error:
              parsed.error.issues[0]?.message ??
              "Payload audio/teks tidak valid.",
            details: parsed.error.flatten(),
          },
          { status: 400 }
        );
      }

      audioBase64 = parsed.data.audioBase64;
      if (audioBase64 && audioBase64.length > MAX_AUDIO_BASE64_LENGTH) {
        return NextResponse.json(
          { error: "Ukuran payload audio melebihi batas maksimal 10 MB." },
          { status: 413 }
        );
      }
      mimeType = parsed.data.mimeType;
      manualText = parsed.data.manualText;
      clientSttTranscript = parsed.data.sttTranscript;
      clientSttDetectedLang = parsed.data.sttDetectedLang;
      clientSttSpeakerHint = parsed.data.sttSpeakerHint;
      clientSttSource = parsed.data.sttSource;
      directionOverride = parsed.data.direction;
      audioChannel = parsed.data.audioChannel ?? "unknown";
      includePinyin = parsed.data.includePinyin ?? true;
      pinnedSpeakerId = parsed.data.pinnedSpeakerId ?? "";
      pinnedSpeakerLabel = parsed.data.pinnedSpeakerLabel ?? "";
    }

    const db = getDb();

    const [session, activeGlossary, recentDesc, appConfig] = await Promise.all([
      getCachedSession(id),
      getCachedActiveGlossary(),
      db
        .select({
          detectedLang: transcriptSegments.detectedLang,
          textId: transcriptSegments.textId,
          textZhTw: transcriptSegments.textZhTw,
          speakerId: transcriptSegments.speakerId,
          speakerLabel: transcriptSegments.speakerLabel,
        })
        .from(transcriptSegments)
        .where(eq(transcriptSegments.sessionId, id))
        .orderBy(desc(transcriptSegments.seq))
        .limit(5),
      getAppConfig(),
    ]);

    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    const recentSegments = recentDesc.reverse();
    const knownSpeakers = Array.isArray(session.speakers)
      ? session.speakers
      : [];

    const pinnedSpeaker =
      pinnedSpeakerId && pinnedSpeakerLabel
        ? { id: pinnedSpeakerId, label: pinnedSpeakerLabel }
        : pinnedSpeakerId
          ? knownSpeakers.find((s) => s.id === pinnedSpeakerId) ?? null
          : null;

    const effectiveDirection = directionOverride ?? session.direction;
    const provider = await getAIProvider(appConfig);
    const activeSttMode = appConfig.sttProvider ?? "ai_provider";
    const isElevenLabsHttpMode =
      activeSttMode === "elevenlabs" || activeSttMode === "elevenlabs_wss";
    const isGoogleChirpHttpMode =
      activeSttMode === "google_chirp_http" ||
      activeSttMode === "google_chirp_grpc";
    const isGroqWhisperMode = activeSttMode === "groq_whisper";

    let sttTranscript = "";
    let usedSttProvider: string = activeSttMode;
    let result;

    if (clientSttTranscript?.trim()) {
      sttTranscript = clientSttTranscript.trim();
      usedSttProvider = clientSttSource?.trim() || activeSttMode;
      result = await provider.transcribeAndTranslate({
        sttTranscript,
        sttDetectedLang: clientSttDetectedLang,
        sttSpeakerHint: clientSttSpeakerHint,
        direction: effectiveDirection,
        mode: session.mode,
        contextNotes: session.contextNotes,
        glossary: activeGlossary,
        recentSegments,
        includePinyin,
        audioChannel,
        knownSpeakers,
        pinnedSpeaker: pinnedSpeaker
          ? { id: pinnedSpeaker.id, label: pinnedSpeaker.label }
          : null,
      });
    } else if (audioBase64 && !manualText?.trim() && isElevenLabsHttpMode) {
      usedSttProvider = "elevenlabs";
      const stt = new ElevenLabsSttProvider({
        apiKey: appConfig.elevenlabsApiKey,
        model: appConfig.elevenlabsModel,
      });
      const sttResult = await stt.transcribe({
        audioBase64,
        mimeType,
        direction: effectiveDirection,
        glossary: activeGlossary,
        diarize: !pinnedSpeaker,
        useKeyterms: Boolean(appConfig.elevenlabsUseKeyterms),
      });

      if (!sttResult.isSpeech || !sttResult.text.trim()) {
        return NextResponse.json({
          skipped: true,
          segment: null,
          sttProvider: usedSttProvider,
          latencyMs: Date.now() - startedAt,
        });
      }

      sttTranscript = sttResult.text.trim();
      result = await provider.transcribeAndTranslate({
        sttTranscript,
        sttDetectedLang: sttResult.languageCode,
        sttSpeakerHint: sttResult.speakerId,
        direction: effectiveDirection,
        mode: session.mode,
        contextNotes: session.contextNotes,
        glossary: activeGlossary,
        recentSegments,
        includePinyin,
        audioChannel,
        knownSpeakers,
        pinnedSpeaker: pinnedSpeaker
          ? { id: pinnedSpeaker.id, label: pinnedSpeaker.label }
          : null,
      });
    } else if (audioBase64 && !manualText?.trim() && isGoogleChirpHttpMode) {
      usedSttProvider = "google_chirp_http";
      const chirp = new GoogleChirpSttProvider({
        projectId: appConfig.googleCloudProjectId,
        location: appConfig.googleCloudLocation,
        model: appConfig.googleCloudModel,
        credentialsJson: appConfig.googleCloudCredentialsJson,
      });
      const chirpResult = await chirp.transcribe({
        audioBase64,
        direction: effectiveDirection,
        glossary: activeGlossary,
        usePhraseSet: appConfig.googleChirpUsePhraseSet ?? true,
      });

      if (!chirpResult.isSpeech || !chirpResult.text.trim()) {
        return NextResponse.json({
          skipped: true,
          segment: null,
          sttProvider: usedSttProvider,
          latencyMs: Date.now() - startedAt,
        });
      }

      sttTranscript = chirpResult.text.trim();
      result = await provider.transcribeAndTranslate({
        sttTranscript,
        sttDetectedLang: chirpResult.languageCode,
        direction: effectiveDirection,
        mode: session.mode,
        contextNotes: session.contextNotes,
        glossary: activeGlossary,
        recentSegments,
        includePinyin,
        audioChannel,
        knownSpeakers,
        pinnedSpeaker: pinnedSpeaker
          ? { id: pinnedSpeaker.id, label: pinnedSpeaker.label }
          : null,
      });
    } else if (audioBase64 && !manualText?.trim() && isGroqWhisperMode) {
      usedSttProvider = "groq_whisper";
      const groq = new GroqWhisperSttProvider({
        apiKey: appConfig.groqApiKey,
        model: appConfig.groqModel,
      });
      const groqResult = await groq.transcribe({
        audioBase64,
        mimeType,
        direction: effectiveDirection,
        glossary: activeGlossary,
      });

      if (!groqResult.isSpeech || !groqResult.text.trim()) {
        return NextResponse.json({
          skipped: true,
          segment: null,
          sttProvider: usedSttProvider,
          latencyMs: Date.now() - startedAt,
        });
      }

      sttTranscript = groqResult.text.trim();
      result = await provider.transcribeAndTranslate({
        sttTranscript,
        sttDetectedLang: groqResult.languageCode,
        direction: effectiveDirection,
        mode: session.mode,
        contextNotes: session.contextNotes,
        glossary: activeGlossary,
        recentSegments,
        includePinyin,
        audioChannel,
        knownSpeakers,
        pinnedSpeaker: pinnedSpeaker
          ? { id: pinnedSpeaker.id, label: pinnedSpeaker.label }
          : null,
      });
    } else {
      usedSttProvider = "ai_provider";
      result = await provider.transcribeAndTranslate({
        audioBase64,
        mimeType,
        manualText,
        direction: effectiveDirection,
        mode: session.mode,
        contextNotes: session.contextNotes,
        glossary: activeGlossary,
        recentSegments,
        includePinyin,
        audioChannel,
        knownSpeakers,
        pinnedSpeaker: pinnedSpeaker
          ? { id: pinnedSpeaker.id, label: pinnedSpeaker.label }
          : null,
      });
    }

    const textId = result.textId?.trim() ?? "";
    const textZhTw = result.textZhTw?.trim() ?? "";

    if (!result.isSpeech || (!textId && !textZhTw)) {
      return NextResponse.json({
        skipped: true,
        segment: null,
        latencyMs: Date.now() - startedAt,
      });
    }

    const resolvedDetection = pinnedSpeaker
      ? {
          speakerId: pinnedSpeaker.id,
          speakerLabel: pinnedSpeaker.label,
          voiceHint: result.speakerVoiceHint ?? "",
          channel: audioChannel,
        }
      : {
          speakerId: result.speakerId || "spk_1",
          speakerLabel: result.speakerLabel || "Pembicara 1",
          voiceHint: result.speakerVoiceHint || "",
          channel: audioChannel,
        };

    const mergedSpeaker = mergeDetectedSpeaker(knownSpeakers, resolvedDetection);

    if (mergedSpeaker.changed) {
      await db
        .update(sessions)
        .set({ speakers: mergedSpeaker.speakers })
        .where(eq(sessions.id, id));
      invalidateSessionCache(id);
      emitSpeakersUpdated(id, mergedSpeaker.speakers);
    }

    let segment: typeof transcriptSegments.$inferSelect | undefined;

    for (let attempt = 1; attempt <= MAX_SEQ_INSERT_ATTEMPTS; attempt++) {
      try {
        const [inserted] = await db
          .insert(transcriptSegments)
          .values({
            id: createId("seg"),
            sessionId: id,
            seq: sql`COALESCE((SELECT MAX(seq) FROM transcript_segments WHERE session_id = ${id}), 0) + 1`,
            detectedLang: result.detectedLang ?? "id",
            sourceText:
              sttTranscript ||
              result.sourceText?.trim() ||
              manualText ||
              textId ||
              textZhTw,
            textId,
            textZhTw,
            pinyin: includePinyin ? result.pinyin?.trim() ?? "" : "",
            speakerId: mergedSpeaker.speaker.id,
            speakerLabel: mergedSpeaker.speaker.label,
            audioChannel,
          })
          .returning();

        segment = inserted;
        break;
      } catch (err) {
        if (isUniqueViolationError(err) && attempt < MAX_SEQ_INSERT_ATTEMPTS) {
          continue;
        }
        throw err;
      }
    }

    if (!segment) {
      throw new Error("Gagal menyimpan segmen transkrip.");
    }

    emitSegment(id, segment);

    return NextResponse.json({
      skipped: false,
      segment,
      speakers: mergedSpeaker.speakers,
      sttProvider: usedSttProvider,
      latencyMs: Date.now() - startedAt,
    });
  } catch (error) {
    console.error("POST /api/sessions/[id]/audio error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memproses audio dan terjemahan AI.",
      },
      { status: 500 }
    );
  }
}
