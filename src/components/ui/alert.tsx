import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "~/lib/utils";

export type AlertTone = "success" | "warning" | "danger" | "info";

const tones: Record<AlertTone, { icon: LucideIcon; className: string }> = {
  success: { icon: CircleCheck, className: "bg-success-soft border-success-border [&>svg]:text-success" },
  warning: { icon: TriangleAlert, className: "bg-warning-soft border-warning-border [&>svg]:text-warning" },
  danger: { icon: CircleAlert, className: "bg-danger-soft border-danger-border [&>svg]:text-danger" },
  info: { icon: Info, className: "bg-info-soft border-info-border [&>svg]:text-info" },
};

/**
 * A callout: an icon and a title, then one or two lines. Status is carried
 * by the icon and words as well as the colour.
 */
export function Alert({
  tone = "info",
  title,
  icon,
  action,
  className,
  children,
}: {
  tone?: AlertTone;
  title: React.ReactNode;
  /** Replaces the tone's icon. */
  icon?: LucideIcon;
  /** A button or link at the end of the row. */
  action?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  const Icon = icon ?? tones[tone].icon;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "shadow-glass-panel text-foreground flex items-start gap-3 rounded-lg border px-3.5 py-3 text-sm",
        tones[tone].className,
        className,
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {children && <div className="text-muted-foreground mt-0.5">{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
