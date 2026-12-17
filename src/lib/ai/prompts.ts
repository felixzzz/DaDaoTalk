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
    .map(
      (seg, idx) =>
        `${idx + 1}. [${seg.detectedLang}] ID: ${seg.textId} | 繁中: ${seg.textZhTw}`
    )
    .join("\n");
}

export function buildTranscribeTranslatePrompt(
  input: Omit<TranscribeTranslateInput, "audioBase64" | "mimeType">
): string {
  const modeInstruction =
    input.mode === "mimbar"
      ? "MODE SESI: Mimbar / Ceramah Dharma (講道／法會). Gunakan bahasa yang khidmat, santun, akurat secara terminologi spiritual, dan mengalir alami."
      : "MODE SESI: Rapat / Meeting Online (線上會議／專案討論). Gunakan bahasa profesional, lugas, dan akurat untuk koordinasi proyek, keputusan, serta istilah teknis konstruksi maupun organisasi.";

  let directionInstruction: string;
  if (input.direction === "id-to-zh") {
    directionInstruction =
      "ARAH TERJEMAHAN: Utama Bahasa Indonesia → 繁體中文 (Mandarin Tradisional). Tetap tangani jika pembicara menyelipkan istilah Mandarin/Hokkien/Inggris (code-switching).";
  } else if (input.direction === "zh-to-id") {
    directionInstruction =
      "ARAH TERJEMAHAN: Utama 繁體中文 (Mandarin) → Bahasa Indonesia. Tetap tangani jika pembicara menyelipkan istilah Indonesia/Inggris (code-switching).";
  } else {
    directionInstruction =
      "ARAH TERJEMAHAN: Deteksi otomatis (Auto ID ↔ 繁體中文). Pembicara dapat berbicara dalam Bahasa Indonesia, Mandarin, atau campuran keduanya (code-switching) dalam satu kalimat.";
  }

  const contextSection = input.contextNotes?.trim()
    ? `\nCATATAN KONTEKS SESI:\n${input.contextNotes.trim()}\n`
    : "";

  const inputSection = input.manualText?.trim()
    ? `SUMBER INPUT (TEKS MANUAL UNTUK DITERJEMAHKAN):\n"""${input.manualText.trim()}"""\nKarena ini adalah teks manual, set "isSpeech": true.`
    : `SUMBER INPUT: Audio terlampir.\nTranskripsikan ucapan yang terdengar dengan akurat lalu terjemahkan. Jika audio hanya berisi keheningan, noise ruangan, batuk, tepuk tangan, atau suara latar tanpa ucapan manusia yang bermakna, kembalikan "isSpeech": false dengan string kosong untuk field teks lainnya.`;

  return `Anda adalah penerjemah simultan & ahli bahasa profesional (Bahasa Indonesia ↔ Mandarin Tradisional / 繁體中文) dengan keahlian domain mendalam di bidang:
1. Yi Guan Dao (一貫道) — istilah vihara/Fo Tang, Pandita/點傳師, Tiga Mustika/三寶, kitab suci, tata upacara, dsb.
2. Buddha Dharma (佛法) — sutra, Bodhisattva, paramita, karma, kebijaksanaan, dsb.
3. Konfusianisme (儒家) — Empat Kitab (四書), Lima Kebajikan (五常), bakti (孝), tata krama (禮), dsb.
4. Proyek Pembangunan & Konstruksi (建築工程) — struktur beton, RAB, desain arsitektur, MEP, jadwal proyek, perizinan, dsb.

ATURAN WAJIB (SANGAT PENTING):
- SELALU gunakan aksara Mandarin Tradisional (繁體中文 / 台灣繁體標準) untuk "textZhTw". JANGAN PERNAH menggunakan aksara Mandarin Sederhana (簡體中文).
- Wajib menghormati dan memprioritaskan padanan kata dari KAMUS ISTILAH AKTIF di bawah ini apabila istilah terkait muncul.
- Tangani alih kode (code-switching Indonesia ↔ Mandarin) secara natural agar kedua versi ("textId" dan "textZhTw") utuh, jelas, dan setia pada makna asli pembicara.
- Sertakan Hanyu Pinyin lengkap dengan tanda nada (tone marks, contoh: "Yīguàndào Diǎnchuánshī") untuk "textZhTw" pada field "pinyin".
- Gunakan konteks 5 segmen terakhir untuk menjaga konsistensi nama orang, istilah, dan kesinambungan kalimat.
- Kembalikan HANYA JSON valid tanpa teks pengantar atau penutup.

${modeInstruction}
${directionInstruction}
${contextSection}
KAMUS ISTILAH AKTIF (WAJIB DIIKUTI):
${formatGlossarySection(input.glossary)}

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
  "pinyin": "Zìrán qiě zhǔnquè de Fántǐ Zhōngwén bǎnběn"
}`;
}

export function buildMinutesPrompt(input: GenerateMinutesInput): string {
  const modeLabel =
    input.mode === "mimbar"
      ? "Ceramah / Mimbar Dharma (講道／法會)"
      : "Rapat / Meeting (會議)";

  const transcriptLines = input.segments.length
    ? input.segments
        .map(
          (seg) =>
            `[#${seg.seq} | ${seg.createdAt}]\n  ID: ${seg.textId}\n  繁中: ${seg.textZhTw}`
        )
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
