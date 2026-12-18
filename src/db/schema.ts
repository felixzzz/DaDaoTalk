import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type SessionMode = "meeting" | "mimbar";
export type TranslationDirection = "auto" | "id-to-zh" | "zh-to-id";
export type SessionStatus = "live" | "ended";
export type DetectedLanguage = "id" | "zh-TW" | "mixed";
export type AudioChannelHint = "mic" | "tab" | "mixed" | "unknown";
export type SpeakerColor =
  | "amber"
  | "sky"
  | "emerald"
  | "violet"
  | "rose"
  | "teal"
  | "orange"
  | "indigo";
export type GlossaryCategory =
  | "yiguandao"
  | "buddha_dharma"
  | "confucianism"
  | "construction"
  | "general";

export interface SpeakerProfile {
  id: string;
  label: string;
  color: SpeakerColor;
  voiceHint: string;
  channel?: AudioChannelHint;
}

export interface BilingualItem {
  id: string;
  zhTw: string;
}

export interface ActionItem {
  taskId: string;
  taskZhTw: string;
  pic: string;
  deadline: string;
}

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  roomCode: text("room_code").notNull().unique(),
  title: text("title").notNull(),
  mode: text("mode").$type<SessionMode>().notNull().default("meeting"),
  direction: text("direction")
    .$type<TranslationDirection>()
    .notNull()
    .default("auto"),
  status: text("status").$type<SessionStatus>().notNull().default("live"),
  contextNotes: text("context_notes").notNull().default(""),
  speakers: jsonb("speakers").$type<SpeakerProfile[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

export const transcriptSegments = pgTable(
  "transcript_segments",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    detectedLang: text("detected_lang")
      .$type<DetectedLanguage>()
      .notNull()
      .default("id"),
    sourceText: text("source_text").notNull(),
    textId: text("text_id").notNull(),
    textZhTw: text("text_zh_tw").notNull(),
    pinyin: text("pinyin").notNull().default(""),
    speakerId: text("speaker_id").notNull().default("spk_1"),
    speakerLabel: text("speaker_label").notNull().default(""),
    audioChannel: text("audio_channel")
      .$type<AudioChannelHint>()
      .notNull()
      .default("unknown"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_segments_session_seq").on(table.sessionId, table.seq),
    uniqueIndex("uidx_segments_session_seq").on(table.sessionId, table.seq),
  ]
);

export const meetingMinutes = pgTable("meeting_minutes", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .unique()
    .references(() => sessions.id, { onDelete: "cascade" }),
  summaryId: text("summary_id").notNull().default(""),
  summaryZhTw: text("summary_zh_tw").notNull().default(""),
  keyPoints: jsonb("key_points").$type<BilingualItem[]>().notNull().default([]),
  decisions: jsonb("decisions").$type<BilingualItem[]>().notNull().default([]),
  actionItems: jsonb("action_items").$type<ActionItem[]>().notNull().default([]),
  rawMarkdown: text("raw_markdown").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const glossaryTerms = pgTable(
  "glossary_terms",
  {
    id: text("id").primaryKey(),
    termId: text("term_id").notNull(),
    termZhTw: text("term_zh_tw").notNull(),
    pinyin: text("pinyin").notNull().default(""),
    category: text("category")
      .$type<GlossaryCategory>()
      .notNull()
      .default("general"),
    notes: text("notes").notNull().default(""),
    isActive: boolean("is_active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_glossary_category").on(table.category)]
);

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
