"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Loader2, X } from "lucide-react";

export interface QrModalProps {
  open: boolean;
  roomCode: string;
  onClose: () => void;
}

export function QrModal({ open, roomCode, onClose }: QrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const roomUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/${roomCode}`
      : `/room/${roomCode}`;

  useEffect(() => {
    if (!open || !roomCode || typeof window === "undefined") return;
    const url = `${window.location.origin}/room/${roomCode}`;
    QRCode.toDataURL(url, {
      width: 280,
      margin: 2,
      color: { dark: "#18181b", light: "#ffffff" },
    })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => {});
  }, [open, roomCode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const copyRoomLink = async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(roomUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard denial
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="QR Peserta Mobile"
    >
      <div
        className="bg-white rounded-2xl border border-zinc-200/80 max-w-sm w-full p-6 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-zinc-900">
            QR Peserta Mobile
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition"
            aria-label="Tutup modal QR"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-500 leading-relaxed">
          Peserta dapat memindai kode QR ini untuk mengikuti terjemahan langsung
          di ponsel mereka.
        </p>

        <div className="flex flex-col items-center justify-center py-2">
          {qrDataUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={qrDataUrl}
              alt={`QR Ruangan ${roomCode}`}
              className="w-56 h-56 rounded-xl border border-zinc-200/80 p-2 bg-white"
            />
          ) : (
            <div className="w-56 h-56 rounded-xl bg-zinc-50 border border-zinc-200/80 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
            </div>
          )}
          <div className="mt-3 text-center">
            <p className="text-[11px] uppercase tracking-wider text-zinc-400">
              Kode Ruangan
            </p>
            <p className="font-mono text-2xl font-bold tracking-widest text-amber-600">
              {roomCode}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-zinc-50 rounded-xl p-1.5 border border-zinc-200/80">
          <input
            type="text"
            readOnly
            value={roomUrl}
            className="flex-1 bg-transparent text-xs font-mono text-zinc-700 px-2 focus:outline-none truncate"
          />
          <button
            type="button"
            onClick={() => void copyRoomLink()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 shrink-0 transition"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Disalin
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Salin Link
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
