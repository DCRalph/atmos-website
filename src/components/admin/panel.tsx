import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

/**
 * A titled box (panel glass tier): a title bar, then a body that scrolls on
 * its own on desktop. On a phone the page scrolls instead, so the body just
 * grows.
 */
export function Panel({
  title,
  aside,
  above,
  className,
  children,
}: {
  title: ReactNode;
  aside?: ReactNode;
  /** Pinned under the title bar, outside the scrolling body. */
  above?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "bg-card bg-sheen shadow-glass-panel flex min-h-0 min-w-0 flex-col rounded-lg border",
        className,
      )}
    >
      <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-1.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {aside}
      </div>
      {above}
      <div className="min-h-0 flex-1 px-3.5 pb-3.5 lg:overflow-y-auto">
        {children}
      </div>
    </section>
  );
}
