"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Loader2, X } from "lucide-react";

export interface QrModalProps {
  open: boolean;
  roomCode: string;
  onClose: () => void;
  path?: string;
  heading?: string;
  description?: string;
}

export function QrModal({
  open,
  roomCode,
  onClose,
  path,
  heading,
  description,
}: QrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const targetPath = path ?? `/room/${roomCode}`;
  const modalHeading = heading ?? "QR Peserta Mobile";
  const modalDescription =
    description ??
    "Peserta dapat memindai kode QR ini untuk mengikuti terjemahan langsung di ponsel mereka tanpa login.";

  const roomUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${targetPath}`
      : targetPath;

  useEffect(() => {
    if (!open || (!roomCode && !path) || typeof window === "undefined") return;
    const url = `${window.location.origin}${targetPath}`;
    QRCode.toDataURL(url, {
      width: 280,
      margin: 2,
      color: { dark: "#111113", light: "#ffffff" },
    })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => {});
  }, [open, roomCode, path, targetPath]);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={modalHeading}
    >
      <div
        className="w-full max-w-sm space-y-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            {!heading && (
              <p className="font-zh text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                手機掃碼加入 · Akses Peserta
              </p>
            )}
            <h3 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              {modalHeading}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            aria-label="Tutup modal QR"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {modalDescription}
        </p>

        <div className="flex flex-col items-center justify-center py-2">
          {qrDataUrl ? (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-2.5 shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={`QR Ruangan ${roomCode}`}
                className="h-52 w-52 rounded-xl"
              />
            </div>
          ) : (
            <div className="flex h-56 w-56 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <Loader2 className="h-6 w-6 animate-spin text-[#c96a22]" />
            </div>
          )}
          <div className="mt-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
              Kode Ruangan
            </p>
            <p className="font-mono-code mt-0.5 text-2xl font-bold tracking-widest text-[#c96a22] dark:text-[#e08238]">
              {roomCode}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5">
          <input
            type="text"
            readOnly
            value={roomUrl}
            aria-label="Tautan ruangan peserta"
            className="font-mono-code flex-1 truncate bg-transparent px-2 text-xs text-zinc-700 focus:outline-none dark:text-zinc-300"
          />
          <button
            type="button"
            onClick={() => void copyRoomLink()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                Disalin
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Salin Link
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
