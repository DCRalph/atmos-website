"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CameraOff, RefreshCw } from "lucide-react";

import { Button } from "~/components/site/ui";
import { cn } from "~/lib/utils";

/**
 * Camera QR scanning.
 *
 * `qr-scanner` is used rather than the native `BarcodeDetector` because Safari
 * on iOS still doesn't ship it, and half the phones on any given door are
 * iPhones. The library uses `BarcodeDetector` under the hood where it exists
 * and falls back to a wasm worker where it doesn't, so this gets the fast path
 * on Android without leaving iOS staff typing ticket numbers all night.
 *
 * The module is imported dynamically: it touches `window` at module scope and
 * would break server rendering.
 *
 * The camera is started exactly once and then left alone. It used to be torn
 * down and rebuilt whenever `onScan` changed identity — which is every time the
 * scan mutation changes state, so once per scan — and re-acquiring a camera
 * stream is slow, flickers, and sometimes just doesn't come back. Nothing in
 * here may depend on a prop that changes per render; the callback is read
 * through a ref instead.
 *
 * It fills whatever it is placed in: the whole screen on the scan tab, a
 * rounded viewfinder on the check tab. The aim marks and the controls around
 * it belong to the caller, as they do in the app.
 */

/** Ignore repeats of the same code for this long, so one badge isn't scanned 8 times. */
const REPEAT_SUPPRESSION_MS = 3500;

/**
 * How long the just-dismissed code stays ignored after a result clears.
 *
 * The phone is still pointed at the same ticket when staff tap Next — they
 * haven't moved yet — so without this the code is read again immediately and
 * the result screen appears never to have closed. Measured from the dismissal
 * rather than the decode, because staff now take as long as they like reading
 * a result and any window measured from the scan has long since lapsed.
 */
const POST_DISMISS_SUPPRESSION_MS = 2500;

type QrScannerInstance = {
  start: () => Promise<void>;
  stop: () => void;
  destroy: () => void;
  hasFlash: () => Promise<boolean>;
  turnFlashOn: () => Promise<void>;
  turnFlashOff: () => Promise<void>;
};

export function CameraScanner({
  onScan,
  paused,
  torch = false,
  onTorchAvailable,
  className,
}: {
  onScan: (token: string) => void;
  /** Freezes decoding while a result is on screen. */
  paused: boolean;
  torch?: boolean;
  /** Told once the camera is up whether this one has a torch at all. */
  onTorchAvailable?: (available: boolean) => void;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<QrScannerInstance | null>(null);
  const lastScanRef = useRef<{
    token: string;
    at: number;
    suppressFor: number;
  } | null>(null);

  // Read through refs so the boot effect below never has to re-run.
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const onTorchAvailableRef = useRef(onTorchAvailable);
  onTorchAvailableRef.current = onTorchAvailable;
  const [attempt, setAttempt] = useState(0);

  // Restart the suppression window when a result clears, rather than letting
  // it run from the original decode.
  const wasPausedRef = useRef(paused);
  useEffect(() => {
    const previous = lastScanRef.current;
    if (wasPausedRef.current && !paused && previous) {
      lastScanRef.current = {
        ...previous,
        at: Date.now(),
        suppressFor: POST_DISMISS_SUPPRESSION_MS,
      };
    }
    wasPausedRef.current = paused;
  }, [paused]);

  const restart = useCallback(() => {
    setError(null);
    setReady(false);
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let instance: QrScannerInstance | null = null;

    async function boot() {
      const video = videoRef.current;
      if (!video) return;

      try {
        const { default: QrScanner } = await import("qr-scanner");
        if (cancelled) return;

        instance = new QrScanner(
          video,
          (result: { data: string }) => {
            if (pausedRef.current) return;

            const previous = lastScanRef.current;
            const now = Date.now();
            if (
              previous?.token === result.data &&
              now - previous.at < previous.suppressFor
            ) {
              return;
            }
            lastScanRef.current = {
              token: result.data,
              at: now,
              suppressFor: REPEAT_SUPPRESSION_MS,
            };
            onScanRef.current(result.data);
          },
          {
            preferredCamera: "environment",
            // The caller draws its own aim marks.
            highlightScanRegion: false,
            highlightCodeOutline: false,
            // A door is a fixed distance; a smaller scan region decodes faster.
            maxScansPerSecond: 8,
            returnDetailedScanResult: true,
          },
        );

        scannerRef.current = instance;
        await instance.start();
        if (cancelled) return;

        setReady(true);
        onTorchAvailableRef.current?.(
          await instance.hasFlash().catch(() => false),
        );
      } catch (cause) {
        if (cancelled) return;
        setError(
          cause instanceof Error && cause.name === "NotAllowedError"
            ? "Camera access was blocked. Allow it in your browser settings, then reload."
            : "Couldn't start the camera.",
        );
      }
    }

    void boot();

    return () => {
      cancelled = true;
      instance?.destroy();
      scannerRef.current = null;
    };
    // `attempt` is the restart handle; nothing else may retrigger this.
  }, [attempt]);

  // iOS suspends the capture when the browser goes to the background and does
  // not always resume it on return, which is how a phone comes out of a pocket
  // showing a frozen frame.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      const video = videoRef.current;
      if (video?.readyState === 0) restart();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [restart]);

  // Follows the prop, and comes back on after a restart if it was on.
  useEffect(() => {
    const scanner = scannerRef.current;
    if (!ready || !scanner) return;
    void (torch ? scanner.turnFlashOn() : scanner.turnFlashOff()).catch(
      () => undefined,
    );
  }, [torch, ready]);

  if (error) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-3 bg-black p-8 text-center",
          className,
        )}
      >
        <CameraOff className="size-8 text-white/45" aria-hidden />
        <p className="text-[15px] text-white/65">{error}</p>
        <Button variant="outline" onClick={restart}>
          <RefreshCw className="size-4" aria-hidden />
          Restart camera
        </Button>
        <p className="text-[13px] text-white/45">
          Typing the number and the door list still work.
        </p>
      </div>
    );
  }

  return (
    <div className={cn("relative overflow-hidden bg-black", className)}>
      <video
        ref={videoRef}
        className="absolute inset-0 size-full object-cover"
        playsInline
        muted
      />

      {!ready && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 text-[13px] text-white/45">
          Starting camera…
        </div>
      )}
    </div>
  );
}
