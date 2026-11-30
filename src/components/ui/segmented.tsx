"use client";

import type { LucideIcon } from "lucide-react";

import { cn } from "~/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  /** With `iconOnly`, the label becomes the tooltip and accessible name. */
  icon?: LucideIcon;
};

/**
 * A small set of mutually exclusive choices in a row, like a chart's range or
 * the theme. Lighter than tabs: it switches what's drawn, not which page
 * you're on. A recessed track with the chosen segment raised (glass tiers).
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  iconOnly = false,
  className,
}: {
  /** What's being chosen, for screen readers: "Range". */
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  iconOnly?: boolean;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "bg-muted shadow-recess inline-flex gap-0.5 rounded-lg p-0.5",
        className,
      )}
    >
      {options.map((option) => {
        const selected = value === option.value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={iconOnly ? option.label : undefined}
            title={iconOnly ? option.label : undefined}
            onClick={() => onChange(option.value)}
            className={cn(
              "focus-visible:ring-ring/50 inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] [&_svg]:size-4 [&_svg]:shrink-0",
              iconOnly ? "aspect-square" : "px-2.5",
              selected
                ? "bg-background bg-sheen text-foreground shadow-glass-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {Icon && <Icon aria-hidden />}
            {!iconOnly && option.label}
          </button>
        );
      })}
    </div>
  );
}
