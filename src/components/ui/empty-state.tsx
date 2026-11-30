import type { LucideIcon } from "lucide-react";

import { cn } from "~/lib/utils";

/** Nothing here yet: an icon tile, a title, one line, and maybe an action. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-6 py-10 text-center",
        className,
      )}
    >
      {Icon && (
        <span className="bg-background bg-sheen shadow-glass-sm text-muted-foreground mb-3 flex aspect-square size-10 shrink-0 items-center justify-center rounded-lg border">
          <Icon className="size-5" aria-hidden />
        </span>
      )}
      <p className="text-sm font-semibold">{title}</p>
      {description && (
        <p className="text-muted-foreground mt-1 max-w-sm text-sm">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
