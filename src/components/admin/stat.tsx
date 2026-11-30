import { cn } from "~/lib/utils";
import type { Series } from "~/components/admin/ticketing/charts";

/** What a figure means, and so its colour. The component picks the token. */
export type StatTone = "gain" | "loss" | "accent";

const toneClass: Record<StatTone, string> = {
  gain: "text-success",
  loss: "text-danger",
  accent: "text-admin-accent-text",
};

function seriesStyle(series?: Series) {
  return series ? { color: `var(--ticket-series-${series})` } : undefined;
}

/** One headline number in a panel-tier box: small caps label, big figure. */
export function StatTile({
  label,
  value,
  sub,
  accent,
  tone,
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  /** Colour the figure as a ticketing series. */
  accent?: Series;
  tone?: StatTone;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-card bg-sheen shadow-glass-panel rounded-lg border p-3",
        className,
      )}
    >
      <p className="text-muted-foreground text-xs tracking-wide uppercase">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 text-2xl font-semibold tabular-nums",
          tone && toneClass[tone],
        )}
        style={seriesStyle(accent)}
      >
        {value}
      </p>
      {sub && <p className="text-muted-foreground mt-0.5 text-sm">{sub}</p>}
    </div>
  );
}

/**
 * Headline numbers without the boxes: label over value, four across, the same
 * information as a row of `StatTile`s in a fraction of the height.
 */
export function StatStrip({
  items,
  className,
}: {
  items: {
    label: string;
    value: React.ReactNode;
    sub?: React.ReactNode;
    accent?: Series;
    tone?: StatTone;
  }[];
  /** For a different number across, like five on a wide screen. */
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4",
        className,
      )}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="flex min-w-0 flex-wrap items-baseline gap-x-2"
        >
          <dt className="text-muted-foreground w-full text-xs tracking-wide uppercase">
            {item.label}
          </dt>
          <dd
            className={cn(
              "text-xl font-semibold tabular-nums",
              item.tone && toneClass[item.tone],
            )}
            style={seriesStyle(item.accent)}
          >
            {item.value}
          </dd>
          {item.sub ? (
            <dd className="text-muted-foreground text-sm">{item.sub}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
