"use client";

import { useEffect, useRef } from "react";

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Acquires a Screen Wake Lock when enabled, re-acquires it when the tab
 * returns to visible, and releases it on unmount or when disabled.
 * Fails silently on unsupported browsers or if permission is denied.
 */
export function useWakeLock(enabled = true): void {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || typeof document === "undefined") {
      return;
    }

    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock?.request) {
      return;
    }

    let cancelled = false;

    const releaseLock = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore release errors
        }
      }
    };

    const acquireLock = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const sentinel = await nav.wakeLock!.request("screen");
        if (cancelled) {
          await sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
      } catch {
        // Fail silently if unsupported, low battery, or denied by browser
      }
    };

    void acquireLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void acquireLock();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void releaseLock();
    };
  }, [enabled]);
}
