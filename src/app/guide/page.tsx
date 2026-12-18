import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  FileText,
  HelpCircle,
  Mic,
  Monitor,
  QrCode,
  Settings,
  Sparkles,
  Tablet,
  Video,
} from "lucide-react";

export default function GuidePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Header */}
      <div className="mb-8">
        <p className="font-zh text-xs font-medium tracking-wide text-zinc-400 dark:text-zinc-500">
          Panduan Operator · 操作指南
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
          Panduan Penggunaan DaDaoTalk
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Ikuti langkah ringkas berikut untuk menjalankan transkrip dan
          terjemahan kontekstual{" "}
          <strong className="font-medium text-zinc-900 dark:text-zinc-200">
            Bahasa Indonesia ↔ <span className="font-zh">繁體中文</span>
          </strong>{" "}
          di mimbar ceramah maupun rapat online, lengkap dengan proyektor, QR
          peserta, dan notulensi dwibahasa.
        </p>
      </div>

      {/* Quick Anchor Links */}
      <nav
        aria-label="Daftar isi panduan"
        className="mb-8 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
      >
        <a
          href="#persiapan"
          className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--border-strong)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
        >
          <Settings className="h-4 w-4 text-zinc-400" />
          1. Persiapan Awal
        </a>
        <a
          href="#mimbar"
          className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--border-strong)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
        >
          <Mic className="h-4 w-4 text-zinc-400" />
          2. Mode Mimbar
        </a>
        <a
          href="#meeting"
          className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--border-strong)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
        >
          <Video className="h-4 w-4 text-zinc-400" />
          3. Meeting Online
        </a>
        <a
          href="#notulensi"
          className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--border-strong)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
        >
          <FileText className="h-4 w-4 text-zinc-400" />
          4. Notulensi &amp; Ekspor
        </a>
        <a
          href="#companion"
          className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--border-strong)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer sm:col-span-2 lg:col-span-4"
        >
          <Tablet className="h-4 w-4 text-zinc-400" />
          5. Companion Mode (Tablet) &amp; Rekaman Audio Sesi
        </a>
      </nav>

      <div className="space-y-6">
        {/* Section 1: Persiapan Awal */}
        <section
          id="persiapan"
          className="scroll-mt-20 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
              <Settings className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                1. Persiapan Awal (API Key &amp; Kamus Istilah)
              </h2>
              <p className="font-zh text-xs text-zinc-400 dark:text-zinc-500">
                事前準備：設定 AI 金鑰與全局術語庫
              </p>
            </div>
          </div>

          <ol className="mt-5 space-y-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                1
              </span>
              <div>
                Buka halaman{" "}
                <Link
                  href="/settings"
                  className="font-medium text-[#c96a22] underline decoration-[#c96a22]/30 underline-offset-2 hover:text-[#b35a17] dark:text-[#e08238]"
                >
                  Pengaturan
                </Link>
                , lalu pilih penyedia AI aktif:
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-zinc-600 dark:text-zinc-400">
                  <li>
                    <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                      Google Gemini API (Direct)
                    </strong>{" "}
                    — disarankan untuk kecepatan dan kualitas audio terbaik
                    (default model:{" "}
                    <code className="font-mono-code rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs text-zinc-800 dark:text-zinc-200">
                      gemini-2.5-flash
                    </code>
                    ).
                  </li>
                  <li>
                    <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                      OpenRouter
                    </strong>{" "}
                    — alternatif bila Anda ingin memakai satu API Key untuk
                    berbagai model seperti{" "}
                    <code className="font-mono-code rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs text-zinc-800 dark:text-zinc-200">
                      google/gemini-2.5-flash
                    </code>{" "}
                    atau{" "}
                    <code className="font-mono-code rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs text-zinc-800 dark:text-zinc-200">
                      openai/gpt-4o-audio-preview
                    </code>
                    .
                  </li>
                </ul>
              </div>
            </li>

            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                2
              </span>
              <div>
                Klik{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  Simpan Pengaturan
                </strong>
                , lalu tekan tombol{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  Test Koneksi AI
                </strong>{" "}
                hingga muncul status{" "}
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  Berhasil
                </span>
                .
              </div>
            </li>

            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                3
              </span>
              <div>
                Periksa{" "}
                <Link
                  href="/glossary"
                  className="font-medium text-[#c96a22] underline decoration-[#c96a22]/30 underline-offset-2 hover:text-[#b35a17] dark:text-[#e08238]"
                >
                  Kamus Istilah Global
                </Link>
                . Istilah bawaan Yi Guan Dao (一貫道), Buddha Dharma (佛法),
                Konfusianisme (儒家), dan Proyek Pembangunan (建築工程) sudah
                tersedia. Tambahkan nama pembicara, nama vihara, atau istilah
                khusus acara Anda sebelum sesi dimulai.
              </div>
            </li>
          </ol>
        </section>

        {/* Section 2: Cara Pakai di Mimbar */}
        <section
          id="mimbar"
          className="scroll-mt-20 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
              <Mic className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                2. Cara Pakai di Mimbar / Ceramah
              </h2>
              <p className="font-zh text-xs text-zinc-400 dark:text-zinc-500">
                講台與法會講座：麥克風 / 混音器 + 投影螢幕 + QR 碼
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <Mic className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                A. Koneksi Audio (Mic / Mixer USB)
              </h3>
              <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                <li>
                  Sambungkan output{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    USB Audio Interface / Mixer
                  </strong>{" "}
                  aula atau mikrofon eksternal ke laptop operator.
                </li>
                <li>
                  Dari Dashboard, klik{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Mulai Sesi Mimbar / Ceramah
                  </strong>
                  , isi judul dan catatan konteks (mis. topik bab kitab).
                </li>
                <li>
                  Di Studio Operator, pilih sumber{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Mic / Mixer
                  </strong>
                  , pilih perangkat audio yang tepat dari daftar mikrofon, lalu
                  uji bicara dan perhatikan indikator level suara bergerak
                  hijau.
                </li>
                <li>
                  Gunakan tab{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Uji Cepat
                  </strong>{" "}
                  (teks) sebelum acara dimulai untuk memastikan istilah khusus
                  di kamus sudah diterjemahkan sesuai harapan.
                </li>
              </ul>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  <Monitor className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                  B. Layar Proyektor (HDMI / Layar Kedua)
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Klik tombol{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Layar Proyektor
                  </strong>{" "}
                  di Studio Operator untuk membuka jendela tampilan layar penuh
                  bebas gangguan. Pindahkan jendela tersebut ke layar proyektor
                  (Extended Display), klik tombol{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Fullscreen
                  </strong>
                  , dan sesuaikan ukuran huruf (
                  <code className="font-mono-code rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[11px] text-zinc-800 dark:text-zinc-200">
                    A-
                  </code>{" "}
                  /{" "}
                  <code className="font-mono-code rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[11px] text-zinc-800 dark:text-zinc-200">
                    A+
                  </code>
                  ) serta tema Gelap/Terang.
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  <QrCode className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                  C. QR Code Peserta (Ponsel)
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Klik tombol{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    QR Peserta
                  </strong>{" "}
                  di Studio atau tampilkan lencana QR langsung di sudut Layar
                  Proyektor. Peserta cukup memindai QR dengan kamera HP untuk
                  membaca terjemahan langsung dalam tampilan{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Dwibahasa
                  </strong>
                  ,{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Indonesia saja
                  </strong>
                  , atau{" "}
                  <strong className="font-zh font-medium text-zinc-900 dark:text-zinc-200">
                    繁體中文 saja
                  </strong>
                  .
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Meeting Online */}
        <section
          id="meeting"
          className="scroll-mt-20 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
              <Video className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                3. Cara Pakai di Meeting Online (Zoom / Google Meet / Teams)
              </h2>
              <p className="font-zh text-xs text-zinc-400 dark:text-zinc-500">
                線上會議：同步收錄麥克風與分頁會議音訊
              </p>
            </div>
          </div>

          <ol className="mt-5 space-y-3.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                1
              </span>
              <div>
                Buka rapat Zoom, Google Meet, atau Microsoft Teams di{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  Google Chrome
                </strong>{" "}
                atau{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  Microsoft Edge
                </strong>{" "}
                (disarankan versi browser agar fitur tangkap audio tab berjalan
                mulus).
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                2
              </span>
              <div>
                Buat sesi baru melalui kartu{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  Mulai Sesi Meeting Online
                </strong>{" "}
                di Dashboard, dengan arah bahasa{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  Otomatis (ID ↔ 繁體中文)
                </strong>
                .
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                3
              </span>
              <div>
                Di Studio Operator, pilih sumber audio{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  Gabungan
                </strong>{" "}
                agar suara Anda dan suara seluruh peserta rapat tertangkap
                sekaligus.
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                4
              </span>
              <div>
                Saat menekan{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  Mulai Transkrip &amp; Terjemahan
                </strong>
                , jendela berbagi layar browser akan muncul. Pilih tab rapat
                Anda dan{" "}
                <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                  pastikan mencentang kotak &ldquo;Also share tab audio&rdquo; /
                  &ldquo;Bagikan juga audio tab&rdquo;
                </strong>
                .
              </div>
            </li>
          </ol>

          <div className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-4 py-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            <strong className="font-medium text-zinc-900 dark:text-zinc-200">
              Tips Headset:
            </strong>{" "}
            Gunakan earphone/headset saat mode Gabungan agar suara dari speaker
            tidak masuk kembali ke mikrofon dan menyebabkan gema ganda.
          </div>
        </section>

        {/* Section 4: Notulensi & Ekspor */}
        <section
          id="notulensi"
          className="scroll-mt-20 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
              <FileText className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                4. Membuat &amp; Mengekspor Notulensi Dwibahasa
              </h2>
              <p className="font-zh text-xs text-zinc-400 dark:text-zinc-500">
                雙語會議紀錄生成與匯出
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-3.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            <p>
              Setelah sesi selesai (atau bahkan di tengah sesi), operator dapat
              menyunting segmen transkrip yang kurang tepat langsung di Studio,
              lalu membuka halaman{" "}
              <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                Notulensi
              </strong>
              .
            </p>
            <ul className="space-y-2.5 text-sm text-zinc-600 dark:text-zinc-400">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Klik{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Buat / Perbarui Notulensi Dwibahasa
                  </strong>{" "}
                  untuk merangkum Ringkasan Eksekutif, Poin Pembahasan,
                  Keputusan Rapat, dan Daftar Tindak Lanjut (PIC &amp; Tenggat)
                  dalam Bahasa Indonesia dan{" "}
                  <span className="font-zh">繁體中文</span>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Word (.docx)
                  </strong>{" "}
                  — menghasilkan dokumen rapi bertabel dwibahasa siap edar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Cetak / PDF
                  </strong>{" "}
                  — menggunakan tata letak cetak bersih (sidebar &amp; toolbar
                  otomatis disembunyikan).
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Markdown (.md)
                  </strong>{" "}
                  &amp;{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Salin WhatsApp
                  </strong>{" "}
                  — langsung siap tempel ke grup WhatsApp panitia atau
                  dokumentasi internal.
                </span>
              </li>
            </ul>
          </div>
        </section>

        {/* Section 5: Companion Mode & Rekaman Audio Sesi */}
        <section
          id="companion"
          className="scroll-mt-20 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
              <Tablet className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                5. Companion Mode (Tablet Penerjemah) &amp; Rekaman Audio Sesi
              </h2>
              <p className="font-zh text-xs text-zinc-400 dark:text-zinc-500">
                平板譯者伴隨模式與議程錄音存檔
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            <p>
              <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                Companion Mode
              </strong>{" "}
              dirancang untuk tablet (iPad/Android) penerjemah di mimbar dengan
              tombol sentuh besar, *stopwatch* jeda/lanjut, serta tampilan dua
              kolom{" "}
              <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                Sumber (Live)
              </strong>{" "}
              dan{" "}
              <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                Saran Terjemahan
              </strong>
              . Buka langsung dari kartu sesi di Dashboard atau pindai{" "}
              <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                QR Companion
              </strong>{" "}
              di Studio Operator.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Mode Tangkap vs Ikuti Operator
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  <li>
                    <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                      Tangkap di Tablet
                    </strong>{" "}
                    — tablet menangkap suara mic, melakukan transkrip &amp;
                    terjemahan langsung, dan dapat merekam audio secara bersamaan.
                  </li>
                  <li>
                    <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                      Ikuti Operator
                    </strong>{" "}
                    — tablet cukup memantau hasil transkrip &amp; terjemahan
                    operator secara *real-time* (hemat baterai &amp; tidak
                    menggandakan pemrosesan AI), tetap mendukung rekaman audio
                    lokal bila diaktifkan.
                  </li>
                </ul>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Rekaman Audio Sesi
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Aktifkan toggle{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Rekam audio
                  </strong>{" "}
                  sebelum menekan{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Mulai
                  </strong>
                  . Audio diunggah bertahap ke server (
                  <code className="font-mono-code rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[11px] text-zinc-800 dark:text-zinc-200">
                    RECORDINGS_DIR
                  </code>
                  ) dan dapat diunduh langsung di layar ringkasan atau diputar
                  kembali di Studio Operator. Gunakan tombol{" "}
                  <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                    Unduh Rekaman
                  </strong>{" "}
                  bila menjalankan aplikasi di hosting *serverless* dengan disk
                  sementara.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Quick CTA Footer */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-600 dark:text-zinc-300">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Siap memulai sesi pertama Anda?
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Pastikan API Key telah teruji di Pengaturan dan istilah khusus
                sudah masuk di Kamus Istilah.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-zinc-400" />
              Pengaturan
            </Link>
            <Link
              href="/glossary"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
              Kamus Istilah
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Ke Dashboard
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
