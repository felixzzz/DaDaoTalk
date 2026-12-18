const TARGET_SAMPLE_RATE = 16000;
const NUM_CHANNELS = 1;
const BITS_PER_SAMPLE = 16;

function resampleTo16k(
  samples: Float32Array,
  inputSampleRate: number
): Float32Array {
  if (samples.length === 0) {
    return new Float32Array(0);
  }
  const safeRate =
    Number.isFinite(inputSampleRate) && inputSampleRate > 0
      ? inputSampleRate
      : TARGET_SAMPLE_RATE;

  if (safeRate === TARGET_SAMPLE_RATE) {
    return samples;
  }

  const ratio = safeRate / TARGET_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(outputLength);

  if (ratio > 1) {
    // Boxcar averaging downsample to reduce aliasing
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < outputLength) {
      const nextOffsetBuffer = Math.min(
        samples.length,
        Math.round((offsetResult + 1) * ratio)
      );
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
        accum += samples[i];
        count++;
      }
      result[offsetResult] = count > 0 ? accum / count : 0;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }
  } else {
    // Linear interpolation for upsampling
    for (let i = 0; i < outputLength; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = samples[idx] ?? 0;
      const s1 = samples[Math.min(idx + 1, samples.length - 1)] ?? s0;
      result[i] = s0 + (s1 - s0) * frac;
    }
  }

  return result;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function encodePcm16kMonoBytes(
  samples: Float32Array,
  inputSampleRate: number
): Uint8Array {
  const resampled = resampleTo16k(samples, inputSampleRate);
  const bytesPerSample = BITS_PER_SAMPLE / 8;
  const dataSize = resampled.length * bytesPerSample;
  const buffer = new ArrayBuffer(dataSize);
  const view = new DataView(buffer);

  let offset = 0;
  for (let i = 0; i < resampled.length; i++) {
    const clamped = Math.max(-1, Math.min(1, resampled[i]));
    const int16 =
      clamped < 0
        ? Math.round(clamped * 0x8000)
        : Math.round(clamped * 0x7fff);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof btoa === "function") {
    const CHUNK_SIZE = 0x8000;
    const parts: string[] = [];
    for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
      const slice = bytes.subarray(i, i + CHUNK_SIZE);
      parts.push(String.fromCharCode(...slice));
    }
    return btoa(parts.join(""));
  }

  return Buffer.from(bytes).toString("base64");
}

export function encodeWav16kMonoBytes(
  samples: Float32Array,
  inputSampleRate: number
): Uint8Array {
  const pcmBytes = encodePcm16kMonoBytes(samples, inputSampleRate);
  const bytesPerSample = BITS_PER_SAMPLE / 8;
  const blockAlign = NUM_CHANNELS * bytesPerSample;
  const byteRate = TARGET_SAMPLE_RATE * blockAlign;
  const dataSize = pcmBytes.byteLength;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");

  // fmt sub-chunk
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // AudioFormat: 1 = PCM
  view.setUint16(22, NUM_CHANNELS, true);
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BITS_PER_SAMPLE, true);

  // data sub-chunk
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  const wavBytes = new Uint8Array(buffer);
  wavBytes.set(pcmBytes, 44);
  return wavBytes;
}

export function encodeWav16kMono(
  samples: Float32Array,
  inputSampleRate: number
): Blob {
  const bytes = encodeWav16kMonoBytes(samples, inputSampleRate);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: "audio/wav" });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof FileReader !== "undefined") {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const commaIndex = result.indexOf(",");
        resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
      };
      reader.onerror = () => {
        reject(new Error("Gagal membaca data audio menjadi base64."));
      };
      reader.readAsDataURL(blob);
    });
  }

  const arrayBuffer = await blob.arrayBuffer();
  return Buffer.from(arrayBuffer).toString("base64");
}
