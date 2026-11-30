import type { ReactNode } from "react";
import type { RouterOutputs } from "~/trpc/react";
import { cn } from "~/lib/utils";

export type Overview = RouterOutputs["dashboard"]["overview"];

/** A small uppercase heading inside a panel, with a count or date beside it. */
export function GroupHeading({
  children,
  aside,
}: {
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <h3 className="text-muted-foreground mt-4 mb-0.5 flex items-baseline gap-2 text-xs font-semibold tracking-wide uppercase first:mt-3">
      {children}
      {aside !== undefined ? (
        <span className="font-normal tracking-normal normal-case">{aside}</span>
      ) : null}
    </h3>
  );
}

/** A thin progress track in the admin accent. */
export function Bar({
  value,
  className,
}: {
  /** 0 to 1. */
  value: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-muted shadow-recess block h-1.5 overflow-hidden rounded-full",
        className,
      )}
    >
      <span
        className="bg-admin-accent bg-sheen-fill block h-full rounded-full shadow-[0_0_8px_var(--admin-accent)]"
        style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }}
      />
    </span>
  );
}

/** `40 min`, `3h`, `2 days`: how far apart two moments are, roughly. */
export function formatGap(ms: number) {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)} days`;
}
