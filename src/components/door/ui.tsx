"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";

import { cn } from "~/lib/utils";
import type { ScanResultTone } from "~/lib/ticketing/scan-results";

/**
 * The door's building blocks, in the app's look.
 *
 * The door runs inside `.site` (see `(door)/layout.tsx`), the same design
 * system the iOS app's door is drawn in: true black, stretched caps for labels,
 * pills for anything pressable, rounded panels with one hard corner where they
 * hang off something. These are the web halves of the app's `@/components/ui`,
 * so the two doors read as one product. Buttons come from `~/components/site/ui`.
 */

/** A raised panel on black, the app's `colors.surface` card. */
export const cardClass = "rounded-xl border border-white/10 bg-white/[0.04]";

/** Text fields. 16px so iOS Safari doesn't zoom in on focus. */
export const fieldClass =
  "h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[16px] text-white outline-none placeholder:text-white/40 focus:border-white/40";

/** The ticket number field: big, monospaced, read back off a printout. */
export const ticketFieldClass = cn(
  fieldClass,
  "h-15 border-2 font-mono text-[20px] tracking-wider",
);

/** Small stretched caps above a section. */
export function Eyebrow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("t-label text-[10px] text-white/45", className)}>
      {children}
    </p>
  );
}

export function Caption({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("text-[13px] leading-[18px] text-white/45", className)}>
      {children}
    </p>
  );
}

/** Empty and error states share a shape. */
export function Notice({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div className="border-y border-white/20 px-4 py-6 text-center">
      <p className="t-display text-[17px]">{title}</p>
      {detail ? (
        <p className="mt-2 text-[13px] text-white/65">{detail}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-white/45">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      {label ? <p className="text-[13px]">{label}</p> : null}
    </div>
  );
}

const PILL_TONE = {
  neutral: "bg-white/10 text-white/65",
  in: "bg-success-soft text-success",
  warn: "bg-warning-soft text-warning",
  deny: "bg-danger-soft text-danger",
  accent: "bg-site-accent text-site-accent-ink",
} as const;

/** Status chip: in, warning, refused, plus a neutral and the accent. */
export function Pill({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: keyof typeof PILL_TONE;
}) {
  return (
    <span
      className={cn(
        "t-label inline-block shrink-0 rounded-md px-2 py-1 text-[9px]",
        PILL_TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

/**
 * A row of filter or choice pills, the header's tab shape: soft grey at rest,
 * solid white when picked. Scrolls sideways rather than wrapping, so a long
 * row never pushes the list under it down. `bleed` lets it scroll out to the
 * screen's edges past the column's 16px padding, still starting in line.
 * Pass a grid `className` for a fixed layout instead.
 */
export function Chips<T extends string>({
  options,
  value,
  onChange,
  bleed = false,
  className,
  chipClassName,
}: {
  options: readonly (readonly [T, ReactNode])[];
  value: T | null;
  onChange: (value: T) => void;
  bleed?: boolean;
  className?: string;
  chipClassName?: string;
}) {
  return (
    <div
      className={cn(
        "flex [scrollbar-width:none] gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden",
        bleed && "-mx-4 px-4",
        className,
      )}
    >
      {options.map(([option, label]) => (
        <Chip
          key={option}
          selected={value === option}
          onClick={() => onChange(option)}
          className={chipClassName}
        >
          {label}
        </Chip>
      ))}
    </div>
  );
}

/** One pill. `tone="accent"` outlines it in lime, for a discount that is on. */
export function Chip({
  children,
  selected,
  tone,
  onClick,
  className,
}: {
  children: ReactNode;
  selected: boolean;
  tone?: "accent";
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "t-label inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-transparent px-3.5 text-[10px] whitespace-nowrap transition-colors duration-200 active:opacity-70",
        !selected && "bg-white/10 text-white/65 hover:text-white",
        selected &&
          (tone === "accent"
            ? "border-site-accent bg-site-accent/12 text-site-accent-text"
            : "bg-white text-black"),
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Which way a scan reads at a glance: the dot beside every feed row. */
export const TONE_DOT: Record<ScanResultTone, string> = {
  in: "bg-success",
  out: "bg-danger",
  bad: "bg-warning",
  neutral: "bg-white/40",
};

/** The same, as text. */
export const TONE_TEXT: Record<ScanResultTone, string> = {
  in: "text-success",
  out: "text-danger",
  bad: "text-warning",
  neutral: "text-white/65",
};

/**
 * A sheet over the door, the web's version of the app's page sheets: it rises
 * from the bottom to just under the status bar, over a dimmed backdrop. Tapping
 * the backdrop or pressing Escape closes it.
 */
export function Sheet({
  children,
  onClose,
  label,
  className,
}: {
  children: ReactNode;
  onClose: () => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal
        aria-label={label}
        className={cn(
          "mx-auto flex max-h-[calc(100dvh-env(safe-area-inset-top)-0.75rem)] w-full max-w-lg flex-col rounded-t-[20px] border-t border-white/15 bg-black pb-[env(safe-area-inset-bottom)]",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** A text link in a sheet's top row: Done, Cancel. */
export function SheetLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="t-label shrink-0 px-1 py-2 text-[11px] text-white/65 hover:text-white"
    >
      {children}
    </button>
  );
}
