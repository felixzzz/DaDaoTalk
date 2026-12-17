import type { GlossaryCategory } from "./schema";

export interface GlossarySeedEntry {
  termId: string;
  termZhTw: string;
  pinyin: string;
  category: GlossaryCategory;
  notes: string;
}

export const DEFAULT_GLOSSARY_SEED: GlossarySeedEntry[] = [
  // ========================
  // YI GUAN DAO (一貫道)
  // ========================
  {
    termId: "Yi Guan Dao / I-Kuan Tao",
    termZhTw: "一貫道",
    pinyin: "Yīguàndào",
    category: "yiguandao",
    notes: "Nama wadah ketuhanan / ajaran Tao",
  },
  {
    termId: "Tuhan Yang Maha Esa (Lao Mu)",
    termZhTw: "明明上帝 / 老母",
    pinyin: "Míngmíng Shàngdì / Lǎomǔ",
    category: "yiguandao",
    notes: "Sebutan Tuhan Yang Maha Esa dalam Yi Guan Dao",
  },
  {
    termId: "Pandita / Dian Chuan Shi",
    termZhTw: "點傳師",
    pinyin: "Diǎnchuánshī",
    category: "yiguandao",
    notes: "Pengemban firman yang mewariskan Tao",
  },
  {
    termId: "Sesepuh / Qian Ren",
    termZhTw: "前人",
    pinyin: "Qiánrén",
    category: "yiguandao",
    notes: "Pemimpin sesepuh wadah ketuhanan",
  },
  {
    termId: "Penceramah / Jiang Shi",
    termZhTw: "講師",
    pinyin: "Jiǎngshī",
    category: "yiguandao",
    notes: "Pengajar dan pembabar dharma di mimbar",
  },
  {
    termId: "Pemilik Vihara / Tan Zhu",
    termZhTw: "壇主",
    pinyin: "Tánzhǔ",
    category: "yiguandao",
    notes: "Penanggung jawab / pemilik Fo Tang",
  },
  {
    termId: "Umat / Rekan Sejalan (Dao Qin)",
    termZhTw: "道親",
    pinyin: "Dàoqīn",
    category: "yiguandao",
    notes: "Sesama umat yang telah memohon Tao",
  },
  {
    termId: "Vihara / Fo Tang",
    termZhTw: "佛堂",
    pinyin: "Fótáng",
    category: "yiguandao",
    notes: "Tempat ibadah / vihara wadah ketuhanan",
  },
  {
    termId: "Vihara Umum / Gong Gong Fo Tang",
    termZhTw: "公共佛堂",
    pinyin: "Gōnggòng Fótáng",
    category: "yiguandao",
    notes: "Vihara umum milik bersama umat",
  },
  {
    termId: "Wadah Ketuhanan / Dao Chang",
    termZhTw: "道場",
    pinyin: "Dàochǎng",
    category: "yiguandao",
    notes: "Komunitas / wadah pembinaan ketuhanan",
  },
  {
    termId: "Memohon Tao (Qiu Dao)",
    termZhTw: "求道",
    pinyin: "Qiúdào",
    category: "yiguandao",
    notes: "Upacara inisiasi menerima petunjuk Tao",
  },
  {
    termId: "Menjalankan Tao (Ban Dao)",
    termZhTw: "辦道",
    pinyin: "Bàndào",
    category: "yiguandao",
    notes: "Menyelenggarakan pelayanan dan kegiatan Tao",
  },
  {
    termId: "Membina Diri (Xiu Dao)",
    termZhTw: "修道",
    pinyin: "Xiūdào",
    category: "yiguandao",
    notes: "Pembinaan moral dan spiritual diri",
  },
  {
    termId: "Membimbing Orang Memohon Tao (Du Ren)",
    termZhTw: "渡人",
    pinyin: "Dùrén",
    category: "yiguandao",
    notes: "Mengajak dan membimbing orang lain mengenal Tao",
  },
  {
    termId: "Pembinaan Lanjutan (Cheng Quan)",
    termZhTw: "成全",
    pinyin: "Chéngquán",
    category: "yiguandao",
    notes: "Mendampingi dan menguatkan keyakinan umat",
  },
  {
    termId: "Tiga Mustika (San Bao)",
    termZhTw: "三寶",
    pinyin: "Sānbǎo",
    category: "yiguandao",
    notes: "Tiga pusaka spiritual yang diterima saat Qiu Dao",
  },
  {
    termId: "Petunjuk Guru Agung (Ming Shi Yi Zhi)",
    termZhTw: "明師一指",
    pinyin: "Míngshī Yīzhǐ",
    category: "yiguandao",
    notes: "Penunjukan pintu gerbang sejati oleh Guru Penerang",
  },
  {
    termId: "Sidang Dharma (Fa Hui)",
    termZhTw: "法會",
    pinyin: "Fǎhuì",
    category: "yiguandao",
    notes: "Kelas pembinaan Dharma intensif 2-3 hari",
  },
  {
    termId: "Perintisan Wadah (Kai Huang)",
    termZhTw: "開荒",
    pinyin: "Kāihuāng",
    category: "yiguandao",
    notes: "Membuka dan merintis wadah ketuhanan di daerah baru",
  },
  {
    termId: "Pelaksana Ibadah (Li Jie / Ban Shi Ren Yuan)",
    termZhTw: "辦事人員 / 禮節",
    pinyin: "Bànshì Rényuán / Lǐjié",
    category: "yiguandao",
    notes: "Petugas tata upacara vihara",
  },
  {
    termId: "Para Buddha dan Bodhisattva (Xian Fo)",
    termZhTw: "仙佛",
    pinyin: "Xiānfó",
    category: "yiguandao",
    notes: "Para suci, Buddha, dan Bodhisattva",
  },
  {
    termId: "Firman Tuhan (Tian Ming)",
    termZhTw: "天命",
    pinyin: "Tiānmìng",
    category: "yiguandao",
    notes: "Mandat suci dari Tuhan Yang Maha Esa",
  },
  {
    termId: "Vegetarian / Bervegetaris (Qing Kou)",
    termZhTw: "清口",
    pinyin: "Qīngkǒu",
    category: "yiguandao",
    notes: "Ikrar bervegetaris penuh dan menjaga ucapan",
  },
  {
    termId: "Ikrar Suci (Li Yuan)",
    termZhTw: "立愿",
    pinyin: "Lìyuàn",
    category: "yiguandao",
    notes: "Mengucapkan ikrar pembinaan dan pelayanan",
  },

  // ========================
  // BUDDHA DHARMA (佛法)
  // ========================
  {
    termId: "Buddha Dharma",
    termZhTw: "佛法",
    pinyin: "Fófǎ",
    category: "buddha_dharma",
    notes: "Ajaran kebenaran Sang Buddha",
  },
  {
    termId: "Welas Asih (Ci Bei)",
    termZhTw: "慈悲",
    pinyin: "Cíbēi",
    category: "buddha_dharma",
    notes: "Cinta kasih dan belas kasihan universal",
  },
  {
    termId: "Hukum Sebab Akibat (Yin Guo)",
    termZhTw: "因果",
    pinyin: "Yīnguǒ",
    category: "buddha_dharma",
    notes: "Hukum karma sebab dan akibat",
  },
  {
    termId: "Pahala Kebajikan (Gong De)",
    termZhTw: "功德",
    pinyin: "Gōngdé",
    category: "buddha_dharma",
    notes: "Jasa kebajikan batin yang tulus tanpa pamrih",
  },
  {
    termId: "Bodhicitta / Tekad Kebuddhaan",
    termZhTw: "菩提心",
    pinyin: "Pútíxīn",
    category: "buddha_dharma",
    notes: "Tekad luhur mencapai pencerahan demi semua makhluk",
  },
  {
    termId: "Rintangan Karma (Ye Zhang)",
    termZhTw: "業障",
    pinyin: "Yèzhàng",
    category: "buddha_dharma",
    notes: "Halangan akibat karma masa lampau",
  },
  {
    termId: "Pelimpahan Jasa (Hui Xiang)",
    termZhTw: "迴向",
    pinyin: "Huíxiàng",
    category: "buddha_dharma",
    notes: "Melimpahkan pahala kebajikan kepada semua makhluk",
  },
  {
    termId: "Sila, Samadhi, Prajna",
    termZhTw: "戒定慧",
    pinyin: "Jiè Dìng Huì",
    category: "buddha_dharma",
    notes: "Tiga latihan pokok: disiplin moral, ketenangan batin, kebijaksanaan",
  },
  {
    termId: "Rasa Syukur (Gan En)",
    termZhTw: "感恩",
    pinyin: "Gǎn'ēn",
    category: "buddha_dharma",
    notes: "Sikap berterima kasih atas karunia Tuhan dan sesama",
  },
  {
    termId: "Jodoh / Kondisi Sebab (Yin Yuan)",
    termZhTw: "因緣",
    pinyin: "Yīnyuán",
    category: "buddha_dharma",
    notes: "Pertalian sebab dan kondisi",
  },
  {
    termId: "Hati Nurani / Sifat Sejati (Fo Xing)",
    termZhTw: "佛性 / 本性",
    pinyin: "Fóxìng / Běnxìng",
    category: "buddha_dharma",
    notes: "Watak sejati Kebuddhaan dalam setiap insan",
  },

  // ========================
  // KONFUSIANISME (儒家)
  // ========================
  {
    termId: "Konfusianisme / Ajaran Ru",
    termZhTw: "儒家",
    pinyin: "Rújiā",
    category: "confucianism",
    notes: "Tradisi etika dan filsafat Konfusius",
  },
  {
    termId: "Lima Kebajikan (Ren Yi Li Zhi Xin)",
    termZhTw: "仁義禮智信",
    pinyin: "Rén Yì Lǐ Zhì Xìn",
    category: "confucianism",
    notes: "Cinta kasih, kebenaran, kesusilaan, kebijaksanaan, kejujuran",
  },
  {
    termId: "Bakti kepada Orang Tua (Xiao Dao)",
    termZhTw: "孝道",
    pinyin: "Xiàodào",
    category: "confucianism",
    notes: "Laku bakti utama dalam ajaran Konfusius",
  },
  {
    termId: "Insan Budiman (Junzi)",
    termZhTw: "君子",
    pinyin: "Jūnzǐ",
    category: "confucianism",
    notes: "Pribadi luhur yang berkarakter mulia",
  },
  {
    termId: "Jalan Tengah (Zhong Yong)",
    termZhTw: "中庸",
    pinyin: "Zhōngyōng",
    category: "confucianism",
    notes: "Keseimbangan dan keselarasan tanpa ekstrem",
  },
  {
    termId: "Membina Diri dan Mengatur Keluarga",
    termZhTw: "修身齊家",
    pinyin: "Xiūshēn Qíjiā",
    category: "confucianism",
    notes: "Tahap pembinaan dalam kitab Da Xue (Ajaran Agung)",
  },
  {
    termId: "Dunia Harmoni Agung (Da Tong Shi Jie)",
    termZhTw: "大同世界",
    pinyin: "Dàtóng Shìjiè",
    category: "confucianism",
    notes: "Cita-cita masyarakat dunia yang damai dan selaras",
  },
  {
    termId: "Empat Kitab dan Lima Klasik",
    termZhTw: "四書五經",
    pinyin: "Sìshū Wǔjīng",
    category: "confucianism",
    notes: "Kitab suci utama tradisi Konfusianisme",
  },

  // ========================
  // PROYEK PEMBANGUNAN (建築工程)
  // ========================
  {
    termId: "Rencana Anggaran Biaya (RAB)",
    termZhTw: "工程預算書",
    pinyin: "Gōngchéng Yùsuànshū",
    category: "construction",
    notes: "Dokumen estimasi biaya proyek pembangunan",
  },
  {
    termId: "Pekerjaan Struktur",
    termZhTw: "結構工程",
    pinyin: "Jiégòu Gōngchéng",
    category: "construction",
    notes: "Pekerjaan kolom, balok, pelat lantai, dan rangka utama",
  },
  {
    termId: "Kontraktor / Pemborong",
    termZhTw: "承建商 / 承包商",
    pinyin: "Chéngjiànshāng / Chéngbāoshāng",
    category: "construction",
    notes: "Pihak pelaksana proyek konstruksi",
  },
  {
    termId: "Izin Bangunan (PBG / IMB)",
    termZhTw: "建築執照",
    pinyin: "Jiànzhú Zhízhào",
    category: "construction",
    notes: "Persetujuan Bangunan Gedung resmi dari pemerintah",
  },
  {
    termId: "Gambar Kerja (Shop Drawing)",
    termZhTw: "施工圖",
    pinyin: "Shīgōngtú",
    category: "construction",
    notes: "Gambar teknis detail acuan pelaksanaan di lapangan",
  },
  {
    termId: "Laporan Progres Pembangunan",
    termZhTw: "工程進度報告",
    pinyin: "Gōngchéng Jìndù Bàogào",
    category: "construction",
    notes: "Laporan persentase kemajuan pekerjaan proyek",
  },
  {
    termId: "Pekerjaan Fondasi",
    termZhTw: "地基工程",
    pinyin: "Dìjī Gōngchéng",
    category: "construction",
    notes: "Pekerjaan tiang pancang / fondasi bangunan",
  },
  {
    termId: "Pekerjaan MEP (Mekanikal, Elektrikal, Plambing)",
    termZhTw: "機電工程",
    pinyin: "Jīdiàn Gōngchéng",
    category: "construction",
    notes: "Instalasi listrik, AC, tata udara, dan perpipaan",
  },
  {
    termId: "Serah Terima / Pemeriksaan Akhir",
    termZhTw: "驗收",
    pinyin: "Yànshōu",
    category: "construction",
    notes: "Inspeksi akhir dan serah terima pekerjaan konstruksi",
  },
  {
    termId: "Perubahan Desain / Addendum",
    termZhTw: "變更設計",
    pinyin: "Biàngēng Shèjì",
    category: "construction",
    notes: "Revisi desain atau lingkup pekerjaan di tengah proyek",
  },
  {
    termId: "Pekerjaan Finishing / Arsitektur",
    termZhTw: "裝修工程",
    pinyin: "Zhuāngxiū Gōngchéng",
    category: "construction",
    notes: "Pekerjaan lantai, plafon, dinding, dan interior vihara/gedung",
  },
  {
    termId: "Dana Pembangunan / Donasi Proyek",
    termZhTw: "建廟基金 / 建設經費",
    pinyin: "Jiànmiào Jījīn / Jiànshè Jīngfèi",
    category: "construction",
    notes: "Anggaran atau dana sumbangan pembangunan vihara/gedung",
  },
];
