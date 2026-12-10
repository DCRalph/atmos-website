import { cn } from "~/lib/utils";

export type StatusTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral"
  | "accent";

const toneClass: Record<StatusTone, string> = {
  success: "bg-success-soft bg-sheen-soft border-success-border text-success",
  warning: "bg-warning-soft bg-sheen-soft border-warning-border text-warning",
  danger: "bg-danger-soft bg-sheen-soft border-danger-border text-danger",
  info: "bg-info-soft bg-sheen-soft border-info-border text-info",
  neutral: "bg-card bg-sheen text-muted-foreground",
  accent:
    "bg-admin-accent bg-sheen-fill text-admin-accent-ink border-transparent",
};

/**
 * A status chip: a word, never colour alone. `dot` adds a leading dot in the
 * tone's colour for lists where the chip sits beside other text.
 */
export function StatusBadge({
  tone = "neutral",
  dot = false,
  className,
  children,
}: {
  tone?: StatusTone;
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      data-slot="status-badge"
      className={cn(
        "shadow-glass-sm inline-flex h-5 w-fit shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0",
        toneClass[tone],
        className,
      )}
    >
      {dot && (
        <span
          aria-hidden
          className="aspect-square size-1.5 shrink-0 rounded-full bg-current"
        />
      )}
      {children}
    </span>
  );
}
