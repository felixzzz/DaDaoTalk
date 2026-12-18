# DaDaoTalk (大道Talk)

Aplikasi web transkripsi dan terjemahan kontekstual *live* dua arah antara **Bahasa Indonesia ↔ Mandarin Traditional (繁體中文)** beserta generator **Notulensi Dwibahasa**, dirancang khusus untuk kebutuhan **mimbar/ceramah** dan **meeting online**.

## Mengapa DaDaoTalk?

Penerjemah otomatis umum sering kali keliru menangkap istilah khusus maupun konteks pembicaraan. **DaDaoTalk** menggabungkan pemrosesan audio multimodal langsung dengan **Kamus Istilah Global** serta *sliding context window* agar terjemahan tetap akurat untuk domain:

- **Yi Guan Dao (一貫道)** — *Dian Chuan Shi* (點傳師), *Dao Qin* (道親), *Fo Tang* (佛堂), *San Bao* (三寶), *Qiu Dao* (求道), *Fa Hui* (法會), dll.
- **Buddha Dharma (佛法)** — Welas asih (慈悲), *Gong De* (功德), *Hui Xiang* (迴向), *Yin Guo* (因果), dll.
- **Konfusianisme (儒家)** — *Ren Yi Li Zhi Xin* (仁義禮智信), *Xiao Dao* (孝道), *Junzi* (君子), *Zhong Yong* (中庸), dll.
- **Proyek Pembangunan (建築工程)** — RAB (工程預算書), pekerjaan struktur (結構工程), kontraktor (承建商), PBG/IMB (建築執照), gambar kerja (施工圖), serah terima (驗收), dll.

---

## Fitur Utama

- **Transkrip & Terjemahan Live Kontekstual (`ID ↔ 繁體中文`)**
  - Deteksi otomatis dua arah (*Auto-detect*), dukungan kalimat campur (*code-switching*), atau penguncian arah satu arah (`ID → 繁中` / `繁中 → ID`).
  - Wajib menggunakan aksara **Mandarin Traditional (繁體中文)** dan dilengkapi toggle **Pinyin** bertanda nada.
- **3 Mode Input Audio Browser**
  - **Mic / Mixer USB** (untuk mimbar & ruang pertemuan).
  - **Audio Tab Meeting** (menangkap suara dari Google Meet, Zoom Web, Microsoft Teams).
  - **Mode Gabungan (Mic + Meeting)** dengan mixer `AudioContext`, VU meter *live*, dan *Voice Activity Detection* (VAD) otomatis.
- **Layar Proyektor Mimbar (`/projector/[id]`)**
  - Tampilan *fullscreen* kontras tinggi (mode Gelap/Terang), ukuran font `A-` / `A+`, fokus 2–3 kalimat terbaru, dan badge QR opsional.
- **Companion Mode (Tablet Penerjemah) (`/companion/[id]`)**
  - Tampilan *split-screen* ramah sentuh khusus tablet (iPad/Android) untuk penerjemah di mimbar: panel **Sumber (Live)** di kiri dan **Saran Terjemahan** hero + riwayat 6 segmen terakhir di kanan, lengkap dengan *stopwatch*, pengaturan ukuran font (`A-` / `A+`), serta pengalih mode **Tangkap di Tablet** (tablet menangkap mic dan menerjemahkan) atau **Ikuti Operator** (tablet hanya memantau *stream* operator, dengan opsi rekam audio lokal).
- **Rekaman Audio Sesi**
  - Dukungan perekaman audio sesi langsung dari Companion Mode (menggunakan `MediaRecorder` + pengunggahan *chunk* bertahap ke server) dengan pemutar, pengunduhan lokal/server, dan pengelolaan rekaman di Operator Studio.
  - Lokasi penyimpanan dapat diatur melalui variabel `RECORDINGS_DIR` (default `.data/recordings`). **Catatan hosting:** penyimpanan berbasis disk lokal tidak bersifat persisten pada lingkungan *serverless* atau *ephemeral* seperti Vercel; gunakan penyimpanan persisten (VPS/Docker volume) atau fitur unduh lokal untuk menyimpan arsip rekaman secara permanen.
- **Ruang Peserta via QR Code (`/room/[code]`)**
  - Peserta cukup scan QR dari HP untuk membaca subtitle live dengan pilihan tampilan **Dwibahasa**, **Indonesia saja**, atau **繁體中文 saja**.
- **Satu Kamus Istilah Global (`/glossary`)**
  - Sudah terisi **55 istilah bawaan**, dapat ditambah, diedit, dicari, diaktifkan/nonaktifkan, serta diimpor/ekspor (JSON & CSV).
- **Notulensi Rapat Dwibahasa & Ekspor (`/session/[id]/minutes`)**
  - Menghasilkan Ringkasan Eksekutif, Poin Pembahasan, Keputusan Rapat, dan Action Items (PIC & Tenggat) dalam Bahasa Indonesia & 繁體中文 beserta lampiran transkrip lengkap.
  - Ekspor ke **Microsoft Word (`.docx`)**, **Markdown (`.md`)**, **Cetak / PDF**, dan **Salin format WhatsApp**.
- **AI Provider Modular (`/settings`)**
  - Mendukung **Google Gemini API (Direct)**, **OpenRouter**, dan **NVIDIA NIM** (`build.nvidia.com`).
  - Dapat memuat daftar model secara dinamis langsung dari API masing-masing provider.
  - Seluruh pilihan provider default, model, API Key, dan parameter VAD tersimpan persisten di database PostgreSQL/Neon (`app_settings`), dengan `.env.local` sebagai fallback.

---

## Tech Stack

- **Framework**: Next.js 15 (App Router), React 19, TypeScript
- **Styling**: Tailwind CSS v4, Lucide Icons
- **Database & ORM**: PostgreSQL (**Neon**) + Drizzle ORM
- **AI Engine**: `@google/genai` (Google Gemini API), OpenRouter REST API (`input_audio`), & NVIDIA NIM REST API (`build.nvidia.com`)
- **Audio & Ekspor**: Web Audio API (16kHz Mono PCM WAV + VAD), `qrcode`, `docx`
- **Testing**: Vitest

---

## Cara Menjalankan Secara Lokal

### 1. Instal Dependensi
```bash
pnpm install
```

### 2. Konfigurasi Environment
Salin `.env.example` menjadi `.env.local` dan lengkapi kredensial Anda:
```bash
cp .env.example .env.local
```

Isi minimal `DATABASE_URL` (PostgreSQL / Neon) dan salah satu API key AI (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, atau `NVIDIA_API_KEY`):
```env
DATABASE_URL="postgresql://user:password@ep-xxx.neon.tech/neondb?sslmode=require"
AI_PROVIDER="gemini"
GEMINI_API_KEY="your_gemini_api_key"
GEMINI_MODEL="gemini-2.5-flash"
OPENROUTER_API_KEY=""
OPENROUTER_MODEL="google/gemini-2.5-flash"
NVIDIA_API_KEY=""
NVIDIA_MODEL="meta/llama-3.3-70b-instruct"
```

### 3. Push Skema Database
```bash
pnpm db:push
```

### 4. Jalankan Aplikasi
```bash
pnpm dev
```
Buka [http://localhost:3000](http://localhost:3000) di browser (Chrome/Edge direkomendasikan untuk fitur tangkap audio tab meeting).

### 5. Pengujian & Build
```bash
pnpm test
pnpm typecheck
pnpm build
```
