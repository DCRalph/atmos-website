"use client";

import { AlertCircle, CheckCircle2, RotateCcw, X } from "lucide-react";

import { Pending } from "~/components/ui/pending";
import { cn } from "~/lib/utils";
import { formatBytes } from "~/lib/uploads/validate";
import type { UploadItem } from "~/hooks/use-upload";

const STATUS_LABEL: Record<UploadItem["status"], string> = {
  queued: "Waiting",
  preparing: "Preparing",
  uploading: "Uploading",
  processing: "Processing",
  done: "Done",
  error: "Failed",
  cancelled: "Cancelled",
};

/** Per-file progress rows, shared by every upload surface. */
export function UploadProgressList({
  items,
  onCancel,
  onRetry,
  className,
}: {
  items: UploadItem[];
  onCancel?: (itemId: string) => void;
  /** Enables a retry button on failed and cancelled rows. */
  onRetry?: (itemId: string) => void;
  className?: string;
}) {
  if (items.length === 0) return null;

  return (
    <ul className={cn("space-y-2", className)}>
      {items.map((item) => {
        const inFlight =
          item.status === "preparing" ||
          item.status === "uploading" ||
          item.status === "processing";
        const canRetry = item.status === "error" || item.status === "cancelled";

        return (
          <li key={item.id} className="rounded-md border px-3 py-2 text-sm">
            <div className="flex items-center gap-2">
              {item.status === "done" ? (
                <CheckCircle2 className="text-success size-4 shrink-0" />
              ) : item.status === "error" ? (
                <AlertCircle className="text-destructive size-4 shrink-0" />
              ) : inFlight ? (
                <Pending className="text-muted-foreground" />
              ) : (
                <span className="bg-muted-foreground/40 aspect-square size-2 shrink-0 rounded-full" />
              )}

              <span className="min-w-0 flex-1 truncate" title={item.file.name}>
                {item.file.name}
              </span>

              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {item.status === "done" && item.result?.isDuplicate
                  ? "Already uploaded"
                  : item.status === "done"
                    ? formatBytes(item.result?.size ?? item.file.size)
                    : STATUS_LABEL[item.status]}
              </span>

              {onRetry && canRetry ? (
                <button
                  type="button"
                  onClick={() => onRetry(item.id)}
                  className="text-muted-foreground hover:text-foreground bg-background bg-sheen shadow-glass-sm flex shrink-0 items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs"
                  aria-label={`Retry upload of ${item.file.name}`}
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry
                </button>
              ) : null}

              {onCancel && inFlight ? (
                <button
                  type="button"
                  onClick={() => onCancel(item.id)}
                  className="text-muted-foreground hover:text-foreground shrink-0"
                  aria-label={`Cancel upload of ${item.file.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            {inFlight ? (
              <div
                className="bg-muted shadow-recess mt-2 h-1 overflow-hidden rounded-full"
                role="progressbar"
                aria-valuenow={item.progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Upload progress for ${item.file.name}`}
              >
                <div
                  className="bg-admin-accent h-full transition-all duration-200"
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            ) : null}

            {item.error ? (
              <p className="text-destructive mt-1 text-xs">{item.error}</p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
