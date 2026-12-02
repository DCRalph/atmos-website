"use client";

import { useState } from "react";

import { useAccessLevels } from "~/hooks/use-access-levels";
import { formatTimeAgo } from "~/lib/ticketing/dates";
import {
  DENY_REASONS,
  denyReasonLabel,
  type DenyReasonValue,
} from "~/lib/ticketing/deny-reasons";
import { cn } from "~/lib/utils";

/**
 * The door's buttons, drawn the way the app draws them.
 *
 * One rule, everywhere: **the bottom button is always the harmless one.** Next,
 * Cancel, Back, Close: a full-width white pill, same place every time, because
 * that is the button tapped a few hundred times a night without being read, and
 * it must never be the one that lets a stranger in.
 *
 * Anything that changes a decision sits above it, tinted or bordered rather
 * than filled, and says what it is about to do. At arm's length in the dark,
 * "hard to do by accident" matters more than "quick".
 */

/** The safe way off a screen: same size, same colour, same place, every time. */
export function SafeAction({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="t-label flex h-16 w-full items-center justify-center gap-2 rounded-full bg-white text-[15px] text-black disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/**
 * An exception: overriding, refusing, undoing. Never the obvious next tap.
 * `outline` is for refusing, the one that turns somebody away.
 */
export function ExceptionAction({
  children,
  hint,
  onClick,
  disabled,
  variant = "tint",
}: {
  children: React.ReactNode;
  hint?: string;
  onClick: () => void;
  disabled?: boolean;
  variant?: "tint" | "outline";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-1 rounded-[28px] px-4 py-3 text-white disabled:opacity-50",
        variant === "tint" ? "bg-black/25" : "border-2 border-white/60",
      )}
    >
      <span className="t-label flex items-center gap-2 text-[14px]">
        {children}
      </span>
      {hint && <span className="text-[13px] text-white/70">{hint}</span>}
    </button>
  );
}

/** A way somewhere else that decides nothing: check their ID, find them. */
export function SideAction({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="t-label flex min-h-13 w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-white/45 px-4 py-3 text-[13px] text-white disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/**
 * The ordinary action of a screen somebody opened on purpose: admitting from
 * the door list, checking an ID. A white pill, but not the bottom button.
 */
export function PrimaryAction({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="t-label flex h-14 w-full items-center justify-center gap-2 rounded-full bg-white text-[13px] text-black disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/**
 * A panel on a coloured result screen. Square at the top left, the site's
 * notch: it hangs off what's above it.
 */
export const resultPanelClass =
  "w-full max-w-sm rounded-tr-2xl rounded-b-2xl bg-black/20 p-4 text-left";

/**
 * What this ticket gets them past.
 *
 * Sits on whatever colour the result screen is painted, so the tones are solid
 * and high-contrast rather than tints: an AAA badge has to be legible on green,
 * amber and red alike. This is the thing that decides which wristband gets
 * handed over, so on anything above general admission it is loud on purpose.
 */
export function AccessBadge({
  level,
  size = "large",
}: {
  level: string;
  size?: "large" | "small";
}) {
  const meta = useAccessLevels().level(level);
  return (
    <span
      className={cn(
        "t-label inline-block",
        size === "large"
          ? "px-3 py-1.5 text-[17px]"
          : "px-2 py-0.5 text-[10px]",
      )}
      style={{ backgroundColor: meta.badgeBg, color: meta.badgeFg }}
    >
      {meta.short}
    </span>
  );
}

/** What the last staff member wrote when they turned this person away. */
export function DenialCard({
  heading,
  reason,
  note,
  at,
  scannedByName,
  deviceLabel,
}: {
  heading: string;
  reason: string | null;
  note: string | null;
  at: Date;
  scannedByName: string | null;
  deviceLabel: string | null;
}) {
  return (
    <div className={resultPanelClass}>
      <p className="t-label text-[12px]">{heading}</p>
      <p className="t-display mt-2 text-[20px] normal-case">
        {denyReasonLabel(reason)}
      </p>
      {note && <p className="mt-1 text-[15px] text-white/85">“{note}”</p>}
      <p className="mt-2 text-[13px] text-white/75">
        {formatTimeAgo(at)}
        {scannedByName ? ` · ${scannedByName}` : ""}
        {deviceLabel ? ` · ${deviceLabel}` : ""}
      </p>
    </div>
  );
}

/**
 * The reason list.
 *
 * Fixed options rather than a text box: they get tapped one-handed in the
 * dark, and they're the thing the next scanner reads back off the ticket. The
 * note is there for the detail that doesn't fit a label. Picking a reason and
 * confirming are separate taps, so this is its own confirmation: there is no
 * extra screen after it.
 */
export function DenyReasonPicker({
  attendee,
  pending,
  onCancel,
  onConfirm,
}: {
  attendee: string | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (reason: DenyReasonValue, note: string) => void;
}) {
  const [reason, setReason] = useState<DenyReasonValue | null>(null);
  const [note, setNote] = useState("");

  return (
    <div className="bg-danger-solid fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white">
      <div className="flex-1 overflow-y-auto px-5 pt-8">
        <p className="t-heading text-[30px]">Why refuse?</p>
        <p className="mt-2 text-[15px] text-white/80">
          {attendee ? `${attendee} · ` : ""}the next scanner will see this
        </p>

        <div className="mt-6 grid grid-cols-2 gap-2.5">
          {DENY_REASONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setReason(option.value)}
              aria-pressed={reason === option.value}
              className={cn(
                "flex h-20 items-center justify-center rounded-2xl px-2 text-center text-[15px] font-semibold",
                reason === option.value
                  ? "bg-white text-black"
                  : "border border-white/30 bg-black/15 text-white",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <label className="mt-5 block">
          <span className="t-label text-[10px] text-white/70">
            Note (optional)
          </span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Anything the next person should know"
            className="mt-2 h-12 w-full rounded-xl border border-white/30 bg-black/20 px-4 text-[16px] text-white outline-none placeholder:text-white/45 focus:border-white/70"
          />
        </label>
      </div>

      <div className="space-y-3 p-5 pb-8">
        <ExceptionAction
          variant="outline"
          onClick={() => reason && onConfirm(reason, note)}
          disabled={!reason || pending}
          hint={reason ? undefined : "Pick a reason first"}
        >
          {pending ? "Refusing…" : "Refuse entry"}
        </ExceptionAction>
        <SafeAction onClick={onCancel} disabled={pending}>
          Back
        </SafeAction>
      </div>
    </div>
  );
}
