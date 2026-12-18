import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import type { MinutesExportData } from "./markdown";

export type { MinutesExportData, MinutesExportSegment } from "./markdown";

const BORDER_COLOR = "D6D3D1";
const HEADER_BG = "F5F5F4";
const ACCENT_COLOR = "92400E";
const MUTED_COLOR = "57534E";
const FONT_FAMILY = "Noto Sans TC";

const CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 1, color: BORDER_COLOR },
  bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER_COLOR },
  left: { style: BorderStyle.SINGLE, size: 1, color: BORDER_COLOR },
  right: { style: BorderStyle.SINGLE, size: 1, color: BORDER_COLOR },
};

const CELL_MARGINS = {
  top: 100,
  bottom: 100,
  left: 140,
  right: 140,
};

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

function makeHeaderCell(text: string, widthPct: number): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: { type: ShadingType.CLEAR, fill: HEADER_BG },
    borders: CELL_BORDERS,
    margins: CELL_MARGINS,
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text,
            bold: true,
            size: 20,
            font: FONT_FAMILY,
            color: "1C1917",
          }),
        ],
      }),
    ],
  });
}

function makeTextCell(
  text: string,
  widthPct: number,
  options?: { muted?: boolean; subText?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType] }
): TableCell {
  const paragraphs: Paragraph[] = [
    new Paragraph({
      alignment: options?.align,
      children: [
        new TextRun({
          text: text || "-",
          size: 20,
          font: FONT_FAMILY,
          color: options?.muted ? MUTED_COLOR : "1C1917",
        }),
      ],
    }),
  ];

  if (options?.subText?.trim()) {
    paragraphs.push(
      new Paragraph({
        spacing: { before: 40 },
        children: [
          new TextRun({
            text: options.subText.trim(),
            italics: true,
            size: 17,
            font: FONT_FAMILY,
            color: MUTED_COLOR,
          }),
        ],
      })
    );
  }

  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: CELL_BORDERS,
    margins: CELL_MARGINS,
    children: paragraphs,
  });
}

function makeSectionHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 26,
        font: FONT_FAMILY,
        color: ACCENT_COLOR,
      }),
    ],
  });
}

export async function buildMinutesDocxBuffer(
  data: MinutesExportData
): Promise<Buffer> {
  const modeLabel =
    data.mode === "mimbar"
      ? "Mimbar / Ceramah (講道／法會)"
      : "Meeting Online (線上會議)";

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: "NOTULENSI DWIBAHASA / 雙語會議記錄",
          bold: true,
          size: 32,
          font: FONT_FAMILY,
          color: ACCENT_COLOR,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: data.title,
          bold: true,
          size: 28,
          font: FONT_FAMILY,
          color: "1C1917",
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: `Mode / 模式: ${modeLabel}   |   Kode Ruang / 代碼: ${data.roomCode}   |   Tanggal / 日期: ${formatDateTime(data.createdAt)}`,
          size: 18,
          font: FONT_FAMILY,
          color: MUTED_COLOR,
        }),
      ],
    }),
  ];

  if (data.contextNotes?.trim()) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: `Catatan Konteks / 背景備註: ${data.contextNotes.trim()}`,
            italics: true,
            size: 18,
            font: FONT_FAMILY,
            color: MUTED_COLOR,
          }),
        ],
      })
    );
  }

  // 1. Summary Table
  children.push(makeSectionHeading("1. Ringkasan Eksekutif / 執行摘要"));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeHeaderCell("Bahasa Indonesia", 50),
            makeHeaderCell("繁體中文", 50),
          ],
        }),
        new TableRow({
          children: [
            makeTextCell(data.summaryId || "-", 50),
            makeTextCell(data.summaryZhTw || "-", 50),
          ],
        }),
      ],
    })
  );

  // 2. Key Points Table
  children.push(makeSectionHeading("2. Poin Pembahasan Utama / 主要討論事項"));
  if (data.keyPoints.length === 0) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: "Tidak ada poin pembahasan yang tercatat. / 尚無記錄。",
            italics: true,
            size: 20,
            font: FONT_FAMILY,
            color: MUTED_COLOR,
          }),
        ],
      })
    );
  } else {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeHeaderCell("No", 8),
              makeHeaderCell("Bahasa Indonesia", 46),
              makeHeaderCell("繁體中文", 46),
            ],
          }),
          ...data.keyPoints.map(
            (item, idx) =>
              new TableRow({
                children: [
                  makeTextCell(String(idx + 1), 8, {
                    align: AlignmentType.CENTER,
                  }),
                  makeTextCell(item.id, 46),
                  makeTextCell(item.zhTw, 46),
                ],
              })
          ),
        ],
      })
    );
  }

  // 3. Decisions Table
  children.push(makeSectionHeading("3. Keputusan / 決議事項"));
  if (data.decisions.length === 0) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: "Tidak ada keputusan khusus yang tercatat. / 尚無決議事項。",
            italics: true,
            size: 20,
            font: FONT_FAMILY,
            color: MUTED_COLOR,
          }),
        ],
      })
    );
  } else {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeHeaderCell("No", 8),
              makeHeaderCell("Bahasa Indonesia", 46),
              makeHeaderCell("繁體中文", 46),
            ],
          }),
          ...data.decisions.map(
            (item, idx) =>
              new TableRow({
                children: [
                  makeTextCell(String(idx + 1), 8, {
                    align: AlignmentType.CENTER,
                  }),
                  makeTextCell(item.id, 46),
                  makeTextCell(item.zhTw, 46),
                ],
              })
          ),
        ],
      })
    );
  }

  // 4. Action Items Table
  children.push(
    makeSectionHeading("4. Daftar Tindak Lanjut / 待辦事項 (Action Items)")
  );
  if (data.actionItems.length === 0) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: "Tidak ada tindak lanjut yang tercatat. / 尚無待辦事項。",
            italics: true,
            size: 20,
            font: FONT_FAMILY,
            color: MUTED_COLOR,
          }),
        ],
      })
    );
  } else {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeHeaderCell("No", 7),
              makeHeaderCell("Tugas (ID)", 33),
              makeHeaderCell("任務 (繁體中文)", 33),
              makeHeaderCell("PIC", 14),
              makeHeaderCell("Tenggat", 13),
            ],
          }),
          ...data.actionItems.map(
            (item, idx) =>
              new TableRow({
                children: [
                  makeTextCell(String(idx + 1), 7, {
                    align: AlignmentType.CENTER,
                  }),
                  makeTextCell(item.taskId, 33),
                  makeTextCell(item.taskZhTw, 33),
                  makeTextCell(item.pic || "-", 14),
                  makeTextCell(item.deadline || "-", 13),
                ],
              })
          ),
        ],
      })
    );
  }

  // 5. Full Bilingual Transcript Table
  children.push(
    makeSectionHeading("5. Lampiran Transkrip Lengkap / 完整雙語逐字稿")
  );
  if (data.segments.length === 0) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: "Belum ada segmen transkrip. / 尚無逐字稿。",
            italics: true,
            size: 20,
            font: FONT_FAMILY,
            color: MUTED_COLOR,
          }),
        ],
      })
    );
  } else {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeHeaderCell("#", 6),
              makeHeaderCell("Waktu", 11),
              makeHeaderCell("Pembicara", 15),
              makeHeaderCell("Bahasa Indonesia", 34),
              makeHeaderCell("繁體中文 & Pinyin", 34),
            ],
          }),
          ...data.segments.map(
            (seg) =>
              new TableRow({
                children: [
                  makeTextCell(String(seg.seq), 6, {
                    align: AlignmentType.CENTER,
                    muted: true,
                  }),
                  makeTextCell(formatTimeOnly(seg.createdAt), 11, {
                    muted: true,
                  }),
                  makeTextCell(seg.speakerLabel?.trim() || "-", 15, {
                    muted: true,
                  }),
                  makeTextCell(seg.textId, 34),
                  makeTextCell(seg.textZhTw, 34, { subText: seg.pinyin }),
                ],
              })
          ),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
