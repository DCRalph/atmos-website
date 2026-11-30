import { cn } from "~/lib/utils";
import { StatusBadge, type StatusTone } from "~/components/ui/status-badge";
import { formatDate, isGigPast } from "~/lib/date-utils";
import { GIG_FLAGS, type GigFlags } from "~/lib/gig-flags";
import { AFFILIATED_LEAD_MS } from "~/lib/gig-visibility";
import type { GigStatus } from "~Prisma/browser";

const FLAG_TONES: Record<keyof GigFlags, StatusTone> = {
  isTba: "info",
  isAffiliated: "info",
};

/**
 * Where a gig stands, in one word, followed by a chip for each flag that is on
 * when `flags` is passed.
 *
 * "Past" is not a status in the database (it is derived from the dates, and
 * always has been), but from the admin's side it is the same question as draft
 * or live, so it is answered in the same place rather than in a second column
 * nobody reads next to this one. The same goes for an affiliated gig that is
 * published but still further out than its lead time: it is not live yet, so
 * the badge says when it goes up instead. A TBA gig with an announce time
 * says when it will be announced on its chip.
 */
export function GigStatusBadge({
  status,
  startsAt,
  endsAt,
  flags,
  announceAt,
  className,
}: {
  status: GigStatus;
  /** Null when the caller has no dates to hand; the badge just skips "Past". */
  startsAt: Date | null;
  endsAt?: Date | null;
  flags?: GigFlags;
  /** Shown on the TBA chip. */
  announceAt?: Date | null;
  className?: string;
}) {
  const isPast =
    status === "PUBLISHED" &&
    startsAt !== null &&
    isGigPast({ gigStartTime: startsAt, gigEndTime: endsAt ?? null });

  const goesUpAt =
    flags?.isAffiliated && startsAt
      ? new Date(startsAt.getTime() - AFFILIATED_LEAD_MS)
      : null;

  const { label, tone }: { label: string; tone: StatusTone } =
    status === "DRAFT"
      ? { label: "Draft", tone: "warning" }
      : isPast
        ? { label: "Past", tone: "neutral" }
        : goesUpAt && goesUpAt > new Date()
          ? {
              label: `Hidden until ${formatDate(goesUpAt, "extra-short")}`,
              tone: "neutral",
            }
          : { label: "Live", tone: "success" };

  return (
    <span
      className={cn("inline-flex flex-wrap items-center gap-1.5", className)}
    >
      <StatusBadge tone={tone} dot>
        {label}
      </StatusBadge>
      {flags
        ? GIG_FLAGS.filter((flag) => flags[flag.key]).map((flag) => (
            <span key={flag.key} title={flag.summary} className="contents">
              <StatusBadge tone={FLAG_TONES[flag.key]}>
                {flag.key === "isTba" && announceAt
                  ? `${flag.short} until ${formatDate(announceAt, "extra-short")}`
                  : flag.short}
              </StatusBadge>
            </span>
          ))
        : null}
    </span>
  );
}
