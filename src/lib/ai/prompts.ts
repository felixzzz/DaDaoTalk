import type {
  GenerateMinutesInput,
  TranscribeTranslateInput,
} from "./types";

const CATEGORY_LABELS: Record<string, string> = {
  yiguandao: "一貫道 / Yi Guan Dao",
  buddha_dharma: "佛法 / Buddha Dharma",
  confucianism: "儒家 / Konfusianisme",
  construction: "建築工程 / Proyek Pembangunan",
  general: "Umum",
};

function formatGlossarySection(
  glossary: TranscribeTranslateInput["glossary"]
): string {
  if (!glossary.length) {
    return "(Tidak ada istilah khusus aktif)";
  }
  return glossary
    .map((item) => {
      const cat = CATEGORY_LABELS[item.category] ?? item.category;
      const py = item.pinyin ? ` (${item.pinyin})` : "";
      const notes = item.notes ? ` — ${item.notes}` : "";
      return `- [${cat}] ${item.termId} ↔ ${item.termZhTw}${py}${notes}`;
    })
    .join("\n");
}

function formatRecentSegments(
  segments: TranscribeTranslateInput["recentSegments"]
): string {
  const recent = segments.slice(-5);
  if (!recent.length) {
    return "(Belum ada segmen sebelumnya — ini adalah awal sesi)";
  }
  return recent
    .map((seg, idx) => {
      const spk = seg.speakerLabel?.trim()
        ? ` | ${seg.speakerLabel.trim()}${seg.speakerId ? ` (${seg.speakerId})` : ""}`
        : "";
      return `${idx + 1}. [${seg.detectedLang}${spk}] ID: ${seg.textId} | 繁中: ${seg.textZhTw}`;
    })
    .join("\n");
}

function formatKnownSpeakers(
  speakers: TranscribeTranslateInput["knownSpeakers"]
): string {
  if (!speakers || speakers.length === 0) {
    return "(Belum ada pembicara tercatat — mulai dari spk_1 / Pembicara 1)";
  }
  return speakers
    .map((s) => {
      const ch = s.channel && s.channel !== "unknown" ? ` | kanal: ${s.channel}` : "";
      const hint = s.voiceHint ? ` | ciri suara: ${s.voiceHint}` : "";
      return `- ${s.id}: "${s.label}"${ch}${hint}`;
    })
    .join("\n");
}

export function buildTranscribeSystemInstruction(
  glossary: TranscribeTranslateInput["glossary"]
): string {
  return `Anda adalah penerjemah simultan & ahli bahasa profesional (Bahasa Indonesia ↔ Mandarin Tradisional / 繁體中文) dengan keahlian domain mendalam di bidang:
1. Yi Guan Dao (一貫道) — istilah vihara/Fo Tang, Pandita/點傳師, Tiga Mustika/三寶, kitab suci, tata upacara, dsb.
2. Buddha Dharma (佛法) — sutra, Bodhisattva, paramita, karma, kebijaksanaan, dsb.
3. Konfusianisme (儒家) — Empat Kitab (四書), Lima Kebajikan (五常), bakti (孝), tata krama (禮), dsb.
4. Proyek Pembangunan & Konstruksi (建築工程) — struktur beton, RAB, desain arsitektur, MEP, jadwal proyek, perizinan, dsb.

ATURAN WAJIB (SANGAT PENTING):
- SELALU gunakan aksara Mandarin Tradisional (繁體中文 / 台灣繁體標準) untuk "textZhTw". JANGAN PERNAH menggunakan aksara Mandarin Sederhana (簡體中文).
- Wajib menghormati dan memprioritaskan padanan kata dari KAMUS ISTILAH AKTIF di bawah ini apabila istilah terkait muncul.
- Tangani alih kode (code-switching Indonesia ↔ Mandarin) secara natural agar kedua versi ("textId" dan "textZhTw") utuh, jelas, dan setia pada makna asli pembicara.
- Gunakan konteks 5 segmen terakhir untuk menjaga konsistensi nama orang, istilah, pembicara, dan kesinambungan kalimat.
- Kembalikan HANYA JSON valid tanpa teks pengantar atau penutup.

KAMUS ISTILAH AKTIF (WAJIB DIIKUTI):
${formatGlossarySection(glossary)}`;
}

export function buildTranscribeUserPrompt(
  input: Omit<TranscribeTranslateInput, "audioBase64" | "mimeType" | "glossary">
): string {
  const modeInstruction =
    input.mode === "mimbar"
      ? "MODE SESI: Mimbar / Ceramah Dharma (講道／法會). Gunakan bahasa khidmat, santun, dan akurat secara terminologi spiritual."
      : "MODE SESI: Rapat / Meeting Online (線上會議／專案討論). Gunakan bahasa profesional, lugas, dan akurat untuk koordinasi proyek & istilah teknis.";

  let directionInstruction: string;
  if (input.direction === "id-to-zh") {
    directionInstruction =
      "ARAH TERJEMAHAN: Utama Bahasa Indonesia → 繁體中文. Tetap tangani code-switching Mandarin/Hokkien/Inggris.";
  } else if (input.direction === "zh-to-id") {
    directionInstruction =
      "ARAH TERJEMAHAN: Utama 繁體中文 → Bahasa Indonesia. Tetap tangani code-switching Indonesia/Inggris.";
  } else {
    directionInstruction =
      "ARAH TERJEMAHAN: Deteksi otomatis (Auto ID ↔ 繁體中文), termasuk kalimat campuran (code-switching).";
  }

  const contextSection = input.contextNotes?.trim()
    ? `\nCATATAN KONTEKS SESI:\n${input.contextNotes.trim()}\n`
    : "";

  const channelHint =
    input.audioChannel === "mic"
      ? "KANAL AUDIO: Mikrofon Lokal / Mimbar (pembicara di ruangan/operator)."
      : input.audioChannel === "tab"
        ? "KANAL AUDIO: Audio Tab Meeting Online (peserta jarak jauh di Zoom/Meet/Teams)."
        : input.audioChannel === "mixed"
          ? "KANAL AUDIO: Gabungan Mic + Meeting."
          : "KANAL AUDIO: Tidak spesifik.";

  const speakerRule = input.pinnedSpeaker
    ? `IDENTIFIKASI PEMBICARA (DIKUNCI OPERATOR): Pembicara SAAT INI dikunci ke id="${input.pinnedSpeaker.id}", label="${input.pinnedSpeaker.label}". Anda WAJIB memakai speakerId dan speakerLabel tersebut.`
    : `IDENTIFIKASI PEMBICARA (DIARIZATION):
Cocokkan karakteristik suara (gender, timbre, nada, bahasa, dan kanal audio) dengan DAFTAR PEMBICARA DIKETAHUI di bawah.
- Jika suara cocok dengan pembicara yang sudah ada, gunakan "speakerId" dan "speakerLabel" yang persis sama.
- Jika terdengar pembicara baru yang berbeda suara, buat id baru berurutan (misal "spk_2", "spk_3") dan label baru (misal "Pembicara 2" atau sebut nama jika terucap, atau "Pembicara Online 1" jika dari kanal tab).
- Isi "speakerVoiceHint" singkat (mis. "pria dewasa, bariton, Bahasa Indonesia") agar segmen berikutnya konsisten.`;

  const pinyinRule =
    input.includePinyin === false
      ? 'PINYIN: Dimatikan oleh operator — isi "pinyin": "" (string kosong) untuk mempercepat respons.'
      : 'PINYIN: Sertakan Hanyu Pinyin lengkap dengan tanda nada (tone marks, contoh: "Yīguàndào Diǎnchuánshī") untuk "textZhTw" pada field "pinyin".';

  let inputSection: string;
  if (input.manualText?.trim()) {
    inputSection = `SUMBER INPUT (TEKS MANUAL UNTUK DITERJEMAHKAN):\n"""${input.manualText.trim()}"""\nKarena ini adalah teks manual, set "isSpeech": true.`;
  } else if (input.sttTranscript?.trim()) {
    const sttMeta: string[] = [];
    if (input.sttDetectedLang?.trim()) {
      sttMeta.push(`bahasa terdeteksi STT: ${input.sttDetectedLang.trim()}`);
    }
    if (input.sttSpeakerHint?.trim()) {
      sttMeta.push(`hint pembicara STT: ${input.sttSpeakerHint.trim()}`);
    }
    const metaLine = sttMeta.length > 0 ? ` (${sttMeta.join(" | ")})` : "";
    inputSection = `SUMBER INPUT (HASIL IDENTIFIKASI KATA ELEVENLABS SPEECH-TO-TEXT${metaLine}):\n"""${input.sttTranscript.trim()}"""\nTranskrip di atas adalah ucapan asli dari audio. Haluskan/perbaiki ejaan istilah khusus jika perlu sesuai KAMUS ISTILAH AKTIF dan KONTEKS 5 SEGMEN TERAKHIR, set "isSpeech": true, isi "sourceText" sesuai ucapan asli, hasilkan "textId" (Bahasa Indonesia), "textZhTw" (繁體中文 / Mandarin Tradisional — dilarang aksara Sederhana), "pinyin" (bila diaktifkan), "detectedLang", serta tentukan "speakerId"/"speakerLabel" yang konsisten.`;
  } else {
    inputSection = `SUMBER INPUT: Audio terlampir.\nTranskripsikan ucapan yang terdengar dengan akurat lalu terjemahkan. Jika audio hanya berisi keheningan, noise ruangan, batuk, tepuk tangan, atau suara latar tanpa ucapan manusia yang bermakna, kembalikan "isSpeech": false dengan string kosong untuk field teks lainnya.`;
  }

  return `${modeInstruction}
${directionInstruction}
${channelHint}
${pinyinRule}
${contextSection}
${speakerRule}

DAFTAR PEMBICARA DIKETAHUI:
${formatKnownSpeakers(input.knownSpeakers)}

KONTEKS 5 SEGMEN TERAKHIR (UNTUK KESINAMBUNGAN):
${formatRecentSegments(input.recentSegments)}

${inputSection}

FORMAT OUTPUT JSON KETAT:
{
  "isSpeech": true,
  "detectedLang": "id" | "zh-TW" | "mixed",
  "sourceText": "teks asli sesuai yang diucapkan pembicara",
  "textId": "versi Bahasa Indonesia yang alami dan akurat",
  "textZhTw": "自然且準確的繁體中文版本（嚴禁簡體字）",
  "pinyin": "Zìrán qiě zhǔnquè de Fántǐ Zhōngwén bǎnběn",
  "speakerId": "spk_1",
  "speakerLabel": "Pembicara 1",
  "speakerVoiceHint": "deskripsi singkat karakter suara"
}`;
}

export function buildTranscribeTranslatePrompt(
  input: Omit<TranscribeTranslateInput, "audioBase64" | "mimeType">
): string {
  const sys = buildTranscribeSystemInstruction(input.glossary);
  const user = buildTranscribeUserPrompt({
    manualText: input.manualText,
    sttTranscript: input.sttTranscript,
    sttDetectedLang: input.sttDetectedLang,
    sttSpeakerHint: input.sttSpeakerHint,
    direction: input.direction,
    mode: input.mode,
    contextNotes: input.contextNotes,
    recentSegments: input.recentSegments,
    includePinyin: input.includePinyin,
    audioChannel: input.audioChannel,
    knownSpeakers: input.knownSpeakers,
    pinnedSpeaker: input.pinnedSpeaker,
  });
  return `${sys}\n\n${user}`;
}

export function buildMinutesPrompt(input: GenerateMinutesInput): string {
  const modeLabel =
    input.mode === "mimbar"
      ? "Ceramah / Mimbar Dharma (講道／法會)"
      : "Rapat / Meeting (會議)";

  const transcriptLines = input.segments.length
    ? input.segments
        .map((seg) => {
          const spk = seg.speakerLabel?.trim()
            ? ` | ${seg.speakerLabel.trim()}`
            : "";
          return `[#${seg.seq} | ${seg.createdAt}${spk}]\n  ID: ${seg.textId}\n  繁中: ${seg.textZhTw}`;
        })
        .join("\n")
    : "(Transkrip kosong)";

  const contextSection = input.contextNotes?.trim()
    ? `CATATAN KONTEKS:\n${input.contextNotes.trim()}\n`
    : "";

  return `Anda adalah sekretaris rapat dan penulis notulensi dwibahasa profesional (Bahasa Indonesia & Mandarin Tradisional / 繁體中文) yang menguasai terminologi Yi Guan Dao (一貫道), Buddha Dharma (佛法), Konfusianisme (儒家), dan Proyek Pembangunan (建築工程).

TUGAS:
Susun notulensi dwibahasa yang terstruktur, akurat, dan mudah dibaca berdasarkan transkrip sesi berikut.

ATURAN WAJIB:
- SELALU gunakan aksara Mandarin Tradisional (繁體中文) untuk seluruh teks Mandarin. JANGAN PERNAH menggunakan aksara Sederhana (簡體中文).
- Pertahankan istilah baku dari KAMUS ISTILAH AKTIF.
- Perhatikan nama/label pembicara pada setiap segmen transkrip untuk mengatribusikan pernyataan penting, keputusan, dan mengisi kolom "pic" pada "actionItems" secara akurat jika relevan.
- Jangan mengarang keputusan atau tindak lanjut yang tidak ada di transkrip. Jika tidak ada keputusan atau tindak lanjut, kembalikan array kosong [].
- Setiap item pada "keyPoints" dan "decisions" harus berpasangan secara setara dalam Bahasa Indonesia ("id") dan 繁體中文 ("zhTw").
- Setiap item pada "actionItems" berisi "taskId", "taskZhTw", "pic" (isi "-" jika tidak disebutkan), dan "deadline" (isi "-" jika tidak disebutkan).
- Kembalikan HANYA JSON valid tanpa markdown tambahan.

INFORMASI SESI:
- Judul: ${input.title}
- Mode: ${modeLabel}
${contextSection}
KAMUS ISTILAH AKTIF:
${formatGlossarySection(input.glossary)}

TRANSKRIP LENGKAP:
${transcriptLines}

FORMAT OUTPUT JSON KETAT:
{
  "summaryId": "Ringkasan eksekutif yang padat dan jelas dalam Bahasa Indonesia (1-2 paragraf).",
  "summaryZhTw": "簡潔明確的繁體中文執行摘要（1至2段，嚴禁簡體字）。",
  "keyPoints": [
    { "id": "Poin utama dalam Bahasa Indonesia", "zhTw": "繁體中文重點" }
  ],
  "decisions": [
    { "id": "Keputusan dalam Bahasa Indonesia", "zhTw": "繁體中文決議" }
  ],
  "actionItems": [
    {
      "taskId": "Deskripsi tugas dalam Bahasa Indonesia",
      "taskZhTw": "繁體中文待辦任務",
      "pic": "Nama penanggung jawab atau -",
      "deadline": "Tenggat waktu atau -"
    }
  ]
}`;
}

export function parseJsonFromLLM<T>(raw: string): T {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error("Respons AI kosong dan tidak berisi JSON.");
  }

  let cleaned = raw.trim();

  // Strip ```json ... ``` or ``` ... ``` markdown fences
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Fallback: extract outermost JSON object or array
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const candidate = cleaned.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // fall through to array check
      }
    }

    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      const candidate = cleaned.slice(firstBracket, lastBracket + 1);
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // fall through to error
      }
    }

    throw new Error(
      `Gagal mem-parsing JSON dari respons AI: ${cleaned.slice(0, 160)}`
    );
  }
}
