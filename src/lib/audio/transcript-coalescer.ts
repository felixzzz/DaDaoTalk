import type { AudioChannelHint } from "@/db/schema";

export interface CoalescedTranscript {
  text: string;
  languageCode?: string;
  speakerHint?: string;
  audioChannel: AudioChannelHint;
  sttSource: string;
}

export interface TranscriptCoalescerOptions {
  minChars?: number;
  minWords?: number;
  maxWaitMs?: number;
  onFlush: (item: CoalescedTranscript) => void;
}

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
const STRONG_PUNCTUATION_RE = /[.!?。！？…]$/;

export function joinTranscriptFragments(a: string, b: string): string {
  const left = a.trim();
  const right = b.trim();
  if (!left) return right;
  if (!right) return left;

  const lastChar = left[left.length - 1] ?? "";
  const firstChar = right[0] ?? "";
  if (CJK_CHAR_RE.test(lastChar) && CJK_CHAR_RE.test(firstChar)) {
    return `${left}${right}`;
  }
  return `${left} ${right}`;
}

export class TranscriptCoalescer {
  private readonly minChars: number;
  private readonly minWords: number;
  private readonly maxWaitMs: number;
  private readonly onFlush: (item: CoalescedTranscript) => void;

  private buffer: CoalescedTranscript | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: TranscriptCoalescerOptions) {
    this.minChars = options.minChars ?? 45;
    this.minWords = options.minWords ?? 6;
    this.maxWaitMs = options.maxWaitMs ?? 1200;
    this.onFlush = options.onFlush;
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  push(item: CoalescedTranscript): void {
    const cleanText = item.text.trim();
    if (!cleanText) return;

    if (this.buffer) {
      const channelChanged = this.buffer.audioChannel !== item.audioChannel;
      const speakerChanged =
        Boolean(this.buffer.speakerHint) &&
        Boolean(item.speakerHint) &&
        this.buffer.speakerHint !== item.speakerHint;

      if (channelChanged || speakerChanged) {
        this.flush();
      }
    }

    if (!this.buffer) {
      this.buffer = {
        ...item,
        text: cleanText,
      };
    } else {
      this.buffer = {
        text: joinTranscriptFragments(this.buffer.text, cleanText),
        languageCode: item.languageCode || this.buffer.languageCode,
        speakerHint: item.speakerHint || this.buffer.speakerHint,
        audioChannel: item.audioChannel,
        sttSource: item.sttSource,
      };
    }

    const mergedText = this.buffer.text;
    const wordCount = mergedText.split(/\s+/).filter(Boolean).length;
    const endsWithPunctuation = STRONG_PUNCTUATION_RE.test(mergedText);

    if (
      (endsWithPunctuation &&
        (mergedText.length >= this.minChars || wordCount >= this.minWords)) ||
      mergedText.length >= this.minChars * 2
    ) {
      this.flush();
      return;
    }

    this.clearTimer();
    this.timer = setTimeout(() => {
      this.flush();
    }, this.maxWaitMs);
  }

  flush(): void {
    this.clearTimer();
    if (!this.buffer) return;
    const out = this.buffer;
    this.buffer = null;
    this.onFlush(out);
  }

  clear(): void {
    this.clearTimer();
    this.buffer = null;
  }
}
