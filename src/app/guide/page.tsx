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
  Video,
} from "lucide-react";

export default function GuidePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-10">
      {/* Header */}
      <div className="mb-8">
        <p className="font-zh text-xs font-semibold uppercase tracking-widest text-amber-700">
          Panduan Operator · 操作指南
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
          Panduan Penggunaan DaDaoTalk
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">
          Ikuti langkah ringkas berikut untuk menjalankan transkrip dan
          terjemahan kontekstual{" "}
          <strong className="text-stone-800">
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
          className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-stone-700 transition-colors hover:border-amber-300 hover:bg-amber-50/50"
        >
          <Settings className="h-4 w-4 text-amber-700" />
          1. Persiapan Awal
        </a>
        <a
          href="#mimbar"
          className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-stone-700 transition-colors hover:border-amber-300 hover:bg-amber-50/50"
        >
          <Mic className="h-4 w-4 text-amber-700" />
          2. Mode Mimbar
        </a>
        <a
          href="#meeting"
          className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-stone-700 transition-colors hover:border-amber-300 hover:bg-amber-50/50"
        >
          <Video className="h-4 w-4 text-amber-700" />
          3. Meeting Online
        </a>
        <a
          href="#notulensi"
          className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-stone-700 transition-colors hover:border-amber-300 hover:bg-amber-50/50"
        >
          <FileText className="h-4 w-4 text-amber-700" />
          4. Notulensi &amp; Ekspor
        </a>
      </nav>

      <div className="space-y-6">
        {/* Section 1: Persiapan Awal */}
        <section
          id="persiapan"
          className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Settings className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                1. Persiapan Awal (API Key &amp; Kamus Istilah)
              </h2>
              <p className="font-zh text-xs text-stone-500">
                事前準備：設定 AI 金鑰與全局術語庫
              </p>
            </div>
          </div>

          <ol className="mt-5 space-y-3.5 text-sm leading-relaxed text-stone-700">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-700 text-xs font-bold text-white">
                1
              </span>
              <div>
                Buka halaman{" "}
                <Link
                  href="/settings"
                  className="font-semibold text-amber-800 underline decoration-amber-300 underline-offset-2 hover:text-amber-900"
                >
                  Pengaturan
                </Link>
                , lalu pilih penyedia AI aktif:
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-stone-600">
                  <li>
                    <strong>Google Gemini API (Direct)</strong> — disarankan
                    untuk kecepatan dan kualitas audio terbaik (default model:{" "}
                    <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">
                      gemini-2.5-flash
                    </code>
                    ).
                  </li>
                  <li>
                    <strong>OpenRouter</strong> — alternatif bila Anda ingin
                    memakai satu API Key untuk berbagai model seperti{" "}
                    <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">
                      google/gemini-2.5-flash
                    </code>{" "}
                    atau{" "}
                    <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">
                      openai/gpt-4o-audio-preview
                    </code>
                    .
                  </li>
                </ul>
              </div>
            </li>

            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-700 text-xs font-bold text-white">
                2
              </span>
              <div>
                Klik <strong>Simpan Pengaturan</strong>, lalu tekan tombol{" "}
                <strong>Test Koneksi AI</strong> hingga muncul status{" "}
                <span className="font-semibold text-emerald-700">Berhasil</span>
                .
              </div>
            </li>

            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-700 text-xs font-bold text-white">
                3
              </span>
              <div>
                Periksa{" "}
                <Link
                  href="/glossary"
                  className="font-semibold text-amber-800 underline decoration-amber-300 underline-offset-2 hover:text-amber-900"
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
          className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Mic className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                2. Cara Pakai di Mimbar / Ceramah
              </h2>
              <p className="font-zh text-xs text-stone-500">
                講台與法會講座：麥克風 / 混音器 + 投影螢幕 + QR 碼
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4 text-sm leading-relaxed text-stone-700">
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-amber-950">
                <Mic className="h-4 w-4 text-amber-700" />
                A. Koneksi Audio (Mic / Mixer USB)
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-950/85">
                <li>
                  Sambungkan output <strong>USB Audio Interface / Mixer</strong>{" "}
                  aula atau mikrofon eksternal ke laptop operator.
                </li>
                <li>
                  Dari Dashboard, klik{" "}
                  <strong>Mulai Sesi Mimbar / Ceramah</strong>, isi judul dan
                  catatan konteks (mis. topik bab kitab).
                </li>
                <li>
                  Di Studio Operator, pilih sumber{" "}
                  <strong>Mic / Mixer USB</strong>, pilih perangkat audio yang
                  tepat dari daftar mikrofon, lalu uji bicara dan perhatikan
                  indikator VU Meter bergerak hijau.
                </li>
                <li>
                  Gunakan kotak <strong>Uji Terjemahan</strong> (teks) sebelum
                  acara dimulai untuk memastikan istilah khusus di kamus sudah
                  diterjemahkan sesuai harapan.
                </li>
              </ul>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Monitor className="h-4 w-4 text-amber-700" />
                  B. Layar Proyektor (HDMI / Layar Kedua)
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-stone-600">
                  Klik tombol <strong>Layar Proyektor</strong> di Studio
                  Operator untuk membuka jendela tampilan layar penuh bebas
                  gangguan. Pindahkan jendela tersebut ke layar proyektor
                  (Extended Display), klik tombol <strong>Fullscreen</strong>,
                  dan sesuaikan ukuran huruf (<code>A-</code> / <code>A+</code>)
                  serta tema Gelap/Terang.
                </p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <QrCode className="h-4 w-4 text-amber-700" />
                  C. QR Code Peserta (Ponsel)
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-stone-600">
                  Klik tombol <strong>QR Peserta</strong> di Studio atau
                  tampilkan lencana QR langsung di sudut Layar Proyektor.
                  Peserta cukup memindai QR dengan kamera HP untuk membaca
                  terjemahan langsung dalam tampilan{" "}
                  <strong>Dwibahasa</strong>, <strong>Indonesia saja</strong>,
                  atau <strong className="font-zh">繁體中文 saja</strong>.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Meeting Online */}
        <section
          id="meeting"
          className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-200/80 text-stone-800">
              <Video className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                3. Cara Pakai di Meeting Online (Zoom / Google Meet / Teams)
              </h2>
              <p className="font-zh text-xs text-stone-500">
                線上會議：同步收錄麥克風與分頁會議音訊
              </p>
            </div>
          </div>

          <ol className="mt-5 space-y-3 text-sm leading-relaxed text-stone-700">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-800 text-xs font-bold text-white">
                1
              </span>
              <div>
                Buka rapat Zoom, Google Meet, atau Microsoft Teams di{" "}
                <strong>Google Chrome</strong> atau{" "}
                <strong>Microsoft Edge</strong> (disarankan versi browser agar
                fitur tangkap audio tab berjalan mulus).
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-800 text-xs font-bold text-white">
                2
              </span>
              <div>
                Buat sesi baru melalui kartu{" "}
                <strong>Mulai Sesi Meeting Online</strong> di Dashboard, dengan
                arah bahasa <strong>Otomatis (ID ↔ 繁體中文)</strong>.
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-800 text-xs font-bold text-white">
                3
              </span>
              <div>
                Di Studio Operator, pilih sumber audio{" "}
                <strong>Gabungan (Mic + Meeting)</strong> agar suara Anda dan
                suara seluruh peserta rapat tertangkap sekaligus.
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-800 text-xs font-bold text-white">
                4
              </span>
              <div>
                Saat menekan <strong>Mulai Rekam</strong>, jendela berbagi layar
                browser akan muncul. Pilih tab rapat Anda dan{" "}
                <strong>
                  pastikan mencentang kotak &ldquo;Also share tab audio&rdquo; /
                  &ldquo;Bagikan juga audio tab&rdquo;
                </strong>
                .
              </div>
            </li>
          </ol>

          <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-xs text-stone-600">
            <strong>Tips Headset:</strong> Gunakan earphone/headset saat mode
            Gabungan agar suara dari speaker tidak masuk kembali ke mikrofon dan
            menyebabkan gema ganda.
          </div>
        </section>

        {/* Section 4: Notulensi & Ekspor */}
        <section
          id="notulensi"
          className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                4. Membuat &amp; Mengekspor Notulensi Dwibahasa
              </h2>
              <p className="font-zh text-xs text-stone-500">
                雙語會議紀錄生成與匯出
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-3 text-sm leading-relaxed text-stone-700">
            <p>
              Setelah sesi selesai (atau bahkan di tengah sesi), operator dapat
              menyunting segmen transkrip yang kurang tepat langsung di Studio,
              lalu membuka halaman <strong>Notulensi</strong>.
            </p>
            <ul className="space-y-2 text-sm text-stone-700">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Klik <strong>Buat / Perbarui Notulensi Dwibahasa</strong>{" "}
                  untuk merangkum Ringkasan Eksekutif, Poin Pembahasan,
                  Keputusan Rapat, dan Daftar Tindak Lanjut (PIC &amp; Tenggat)
                  dalam Bahasa Indonesia dan{" "}
                  <span className="font-zh">繁體中文</span>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>Download Word (.docx)</strong> — menghasilkan dokumen
                  rapi bertabel dwibahasa siap edar.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>Cetak / Simpan PDF</strong> — menggunakan tata letak
                  cetak bersih (toolbar otomatis disembunyikan).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>Download Markdown (.md)</strong> &amp;{" "}
                  <strong>Salin untuk WhatsApp</strong> — langsung siap tempel
                  ke grup WhatsApp panitia atau dokumentasi internal.
                </span>
              </li>
            </ul>
          </div>
        </section>

        {/* Quick CTA Footer */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50/80 to-white p-5">
          <div className="flex items-center gap-3">
            <Sparkles className="h-5 w-5 text-amber-700" />
            <div>
              <p className="text-sm font-bold text-stone-900">
                Siap memulai sesi pertama Anda?
              </p>
              <p className="text-xs text-stone-600">
                Pastikan API Key telah teruji di Pengaturan dan istilah khusus
                sudah masuk di Kamus Istilah.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <Settings className="h-3.5 w-3.5" />
              Pengaturan
            </Link>
            <Link
              href="/glossary"
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Kamus Istilah
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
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
