"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import type { RouterOutputs } from "~/trpc/react";

type Summary = RouterOutputs["door"]["summary"];

/** The door's tabs, in the app's order. */
export const DOOR_MODES = [
  // Home. Finding somebody by name or typed number is a sheet over the
  // camera rather than a tab, so the scanner is never more than a tap away.
  { value: "scan", label: "Scan" },
  { value: "guests", label: "Guests" },
  { value: "sell", label: "Sell" },
  // The one tab that decides nothing: looks a ticket up and records no scan.
  { value: "check", label: "Check" },
  // Everything else here decides about a ticket; this one decides about the
  // person holding it.
  { value: "id", label: "ID" },
  // A door with no log can't answer "what happened ten minutes ago".
  { value: "log", label: "Log" },
] as const;

export type DoorMode = (typeof DOOR_MODES)[number]["value"];

/**
 * The card floating over every door tab: who is in, out of how many, and the
 * ways to admit somebody. The headcount is the number staff are asked for all
 * night, so it stays on screen rather than living behind a tab.
 *
 * The tabs work like the app's: one white pill slides to the tab you pick and
 * the row scrolls to keep it in view. Glass, because on the scanner it floats
 * over the camera.
 *
 * Reports its height so the tab under it can start below it rather than
 * behind it.
 */
export function DoorHeader({
  summary,
  deviceLabel,
  mode,
  onMode,
  onHeight,
}: {
  summary: Summary;
  deviceLabel: string;
  mode: DoorMode;
  onMode: (mode: DoorMode) => void;
  onHeight: (height: number) => void;
}) {
  const { event, admitted, sold, notArrived } = summary;
  const card = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const tabs = useRef(new Map<DoorMode, HTMLButtonElement>());
  const [pill, setPill] = useState<{ x: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const node = card.current;
    if (!node) return;
    const observer = new ResizeObserver(() =>
      onHeight(node.getBoundingClientRect().bottom),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [onHeight]);

  // Puts the pill under the active tab and scrolls it into view.
  useLayoutEffect(() => {
    const tab = tabs.current.get(mode);
    if (!tab) return;
    setPill({ x: tab.offsetLeft, width: tab.offsetWidth });
    const scroller = row.current;
    if (!scroller) return;
    const target =
      tab.offsetLeft + tab.offsetWidth / 2 - scroller.clientWidth / 2;
    scroller.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
  }, [mode]);

  const meta = [
    deviceLabel.trim() || null,
    event.venueName,
    event.isR18 ? "R18" : null,
    event.reentryAllowed ? "re-entry ok" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 px-3 pt-[calc(env(safe-area-inset-top)+0.25rem)]">
      <div
        ref={card}
        className="glass-dark pointer-events-auto mx-auto max-w-lg overflow-hidden rounded-[32px]"
      >
        {/* Above everything: losing signal changes what the door can do at
            all, so it outranks the headcount. */}
        <OfflineBanner />

        <div className="flex items-center gap-3 p-3 pb-0">
          <Link
            href="/door"
            aria-label="Back to events"
            className="glass inline-flex size-10 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15"
          >
            <X className="size-[18px]" aria-hidden />
          </Link>

          <div className="min-w-0 flex-1">
            <p className="t-display truncate text-[15px] leading-[18px] normal-case">
              {event.name}
            </p>
            <p className="mt-[3px] truncate text-[13px] text-white/45">
              {meta || "Door"}
            </p>
          </div>

          <div className="text-right">
            <p className="t-display text-[22px] leading-6 tabular-nums">
              {admitted}
              <span className="text-white/45">/{sold}</span>
            </p>
            <p className="t-label mt-[3px] text-[9px] text-white/45">
              {notArrived} to come
            </p>
          </div>
        </div>

        <div
          ref={row}
          role="tablist"
          aria-label="Door"
          className="relative flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-3 pt-3 pb-3 [&::-webkit-scrollbar]:hidden"
        >
          {pill && (
            <span
              aria-hidden
              className="absolute top-3 left-0 h-8 rounded-full bg-white transition-[transform,width] duration-200 ease-out motion-reduce:transition-none"
              style={{
                width: pill.width,
                transform: `translateX(${pill.x}px)`,
              }}
            />
          )}
          {DOOR_MODES.map((entry) => {
            const selected = entry.value === mode;
            return (
              <button
                key={entry.value}
                ref={(node) => {
                  if (node) tabs.current.set(entry.value, node);
                  else tabs.current.delete(entry.value);
                }}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onMode(entry.value)}
                className={`t-label relative h-8 shrink-0 rounded-full px-3.5 text-[10px] transition-colors duration-200 active:scale-95 ${
                  selected
                    ? "text-black"
                    : "bg-white/10 text-white/65 hover:text-white"
                }`}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/**
 * "No signal", said plainly.
 *
 * Scanning is online-only by design: a ticket QR is signed against a secret
 * held in the database, so validating one needs a server read. The door can't
 * work round that, but it can say so the moment it happens rather than let a
 * staffer find out through a scan that hangs.
 */
function OfflineBanner() {
  const offline = useSyncExternalStore(
    subscribeOnline,
    () => !navigator.onLine,
    () => false,
  );

  if (!offline) return null;

  return (
    <div className="bg-warning-solid px-4 py-2 text-white">
      <p className="t-display text-[14px]">No signal</p>
      <p className="text-[13px] text-white/85">
        Scans can&apos;t be checked right now. The list still works from what it
        last loaded. Scan again once you&apos;re back on.
      </p>
    </div>
  );
}
