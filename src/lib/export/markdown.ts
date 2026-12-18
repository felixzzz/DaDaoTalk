import type { ActionItem, BilingualItem, SessionMode } from "@/db/schema";

export interface MinutesExportSegment {
  seq: number;
  detectedLang?: string;
  textId: string;
  textZhTw: string;
  pinyin?: string;
  speakerLabel?: string;
  createdAt: string | Date;
}

export interface MinutesExportData {
  title: string;
  roomCode: string;
  mode: SessionMode;
  createdAt: string | Date;
  endedAt?: string | Date | null;
  contextNotes?: string;
  summaryId: string;
  summaryZhTw: string;
  keyPoints: BilingualItem[];
  decisions: BilingualItem[];
  actionItems: ActionItem[];
  segments: MinutesExportSegment[];
}

function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("id-ID", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatTimeOnly(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function escapeMdCell(text: string): string {
  return (text || "-").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

export function buildMinutesMarkdown(data: MinutesExportData): string {
  const modeLabel =
    data.mode === "mimbar"
      ? "Mimbar / Ceramah (講道／法會)"
      : "Meeting Online (線上會議)";

  const lines: string[] = [];

  lines.push(`# Notulensi Dwibahasa / 雙語會議記錄`);
  lines.push(`## ${data.title}`);
  lines.push("");
  lines.push(`- **Kode Ruang / 房間代碼:** \`${data.roomCode}\``);
  lines.push(`- **Mode / 模式:** ${modeLabel}`);
  lines.push(`- **Tanggal / 日期:** ${formatDateTime(data.createdAt)}`);
  if (data.endedAt) {
    lines.push(`- **Selesai / 結束時間:** ${formatDateTime(data.endedAt)}`);
  }
  if (data.contextNotes?.trim()) {
    lines.push(`- **Catatan Konteks / 背景備註:** ${data.contextNotes.trim()}`);
  }
  lines.push("");

  lines.push(`---`);
  lines.push("");
  lines.push(`## 1. Ringkasan Eksekutif / 執行摘要`);
  lines.push("");
  lines.push(`### Bahasa Indonesia`);
  lines.push(data.summaryId?.trim() || "_Belum ada ringkasan._");
  lines.push("");
  lines.push(`### 繁體中文`);
  lines.push(data.summaryZhTw?.trim() || "_尚無摘要。_");
  lines.push("");

  lines.push(`## 2. Poin Pembahasan Utama / 主要討論事項`);
  lines.push("");
  if (data.keyPoints.length === 0) {
    lines.push(`_Tidak ada poin pembahasan._`);
  } else {
    lines.push(`| No | Bahasa Indonesia | 繁體中文 |`);
    lines.push(`| --- | --- | --- |`);
    data.keyPoints.forEach((item, idx) => {
      lines.push(
        `| ${idx + 1} | ${escapeMdCell(item.id)} | ${escapeMdCell(item.zhTw)} |`
      );
    });
  }
  lines.push("");

  lines.push(`## 3. Keputusan / 決議事項`);
  lines.push("");
  if (data.decisions.length === 0) {
    lines.push(`_Tidak ada keputusan khusus yang tercatat._`);
  } else {
    lines.push(`| No | Bahasa Indonesia | 繁體中文 |`);
    lines.push(`| --- | --- | --- |`);
    data.decisions.forEach((item, idx) => {
      lines.push(
        `| ${idx + 1} | ${escapeMdCell(item.id)} | ${escapeMdCell(item.zhTw)} |`
      );
    });
  }
  lines.push("");

  lines.push(`## 4. Daftar Tindak Lanjut / 待辦事項 (Action Items)`);
  lines.push("");
  if (data.actionItems.length === 0) {
    lines.push(`_Tidak ada tindak lanjut yang tercatat._`);
  } else {
    lines.push(`| No | Tugas (ID) | 任務 (繁體中文) | PIC | Tenggat / 期限 |`);
    lines.push(`| --- | --- | --- | --- | --- |`);
    data.actionItems.forEach((item, idx) => {
      lines.push(
        `| ${idx + 1} | ${escapeMdCell(item.taskId)} | ${escapeMdCell(item.taskZhTw)} | ${escapeMdCell(item.pic)} | ${escapeMdCell(item.deadline)} |`
      );
    });
  }
  lines.push("");

  lines.push(`## 5. Lampiran Transkrip Lengkap / 完整雙語逐字稿`);
  lines.push("");
  if (data.segments.length === 0) {
    lines.push(`_Belum ada segmen transkrip._`);
  } else {
    lines.push(`| # | Waktu | Pembicara | Bahasa Indonesia | 繁體中文 |`);
    lines.push(`| --- | --- | --- | --- | --- |`);
    for (const seg of data.segments) {
      const zhWithPinyin = seg.pinyin?.trim()
        ? `${escapeMdCell(seg.textZhTw)} _(${escapeMdCell(seg.pinyin)})_`
        : escapeMdCell(seg.textZhTw);
      const speaker = escapeMdCell(seg.speakerLabel?.trim() || "-");
      lines.push(
        `| ${seg.seq} | ${formatTimeOnly(seg.createdAt)} | ${speaker} | ${escapeMdCell(seg.textId)} | ${zhWithPinyin} |`
      );
    }
  }
  lines.push("");

  return lines.join("\n");
}

export function buildMinutesWhatsAppText(data: MinutesExportData): string {
  const lines: string[] = [];

  lines.push(`*NOTULENSI DWIBAHASA / 雙語會議記錄*`);
  lines.push(`*${data.title}*`);
  lines.push(`Tanggal: ${formatDateTime(data.createdAt)} | Kode: ${data.roomCode}`);
  lines.push("");

  lines.push(`*1. RINGKASAN / 摘要*`);
  if (data.summaryId?.trim()) {
    lines.push(`🇮🇩 ${data.summaryId.trim()}`);
  }
  if (data.summaryZhTw?.trim()) {
    lines.push(`🇹🇼 ${data.summaryZhTw.trim()}`);
  }
  lines.push("");

  if (data.keyPoints.length > 0) {
    lines.push(`*2. POIN UTAMA / 主要重點*`);
    data.keyPoints.forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.id}`);
      if (item.zhTw) {
        lines.push(`   ${item.zhTw}`);
      }
    });
    lines.push("");
  }

  if (data.decisions.length > 0) {
    lines.push(`*3. KEPUTUSAN / 決議事項*`);
    data.decisions.forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.id}`);
      if (item.zhTw) {
        lines.push(`   ${item.zhTw}`);
      }
    });
    lines.push("");
  }

  if (data.actionItems.length > 0) {
    lines.push(`*4. TINDAK LANJUT / 待辦事項*`);
    data.actionItems.forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.taskId}`);
      if (item.taskZhTw) {
        lines.push(`   ${item.taskZhTw}`);
      }
      lines.push(`   PIC: ${item.pic || "-"} | Tenggat: ${item.deadline || "-"}`);
    });
    lines.push("");
  }

  lines.push(`_Dibuat dengan DaDaoTalk (ID ↔ 繁體中文)_`);

  return lines.join("\n");
}
