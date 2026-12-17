"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  MapPin,
  MoveHorizontal,
  TriangleAlert,
} from "lucide-react";

import { DetailRow } from "~/components/admin/detail-row";
import { HirePaymentCell } from "~/components/admin/rentals/hire-invoice-dialog";
import { PackageItemBadge } from "~/components/rentals/package-item-badge";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { StatusBadge, type StatusTone } from "~/components/ui/status-badge";
import {
  toHires,
  weekBars,
  type Hire,
  type HireState,
  type WeekBar,
} from "~/lib/rental-calendar";
import { cn } from "~/lib/utils";
import type { RouterOutputs } from "~/trpc/react";

type Rental = RouterOutputs["rentals"]["adminGetRentals"][number];
type RentalHire = Hire<Rental>;

const WEEK = { weekStartsOn: 1 } as const;

const STATE: Record<
  HireState,
  { label: string; tone: StatusTone; bar: string; line: string }
> = {
  out: {
    label: "Out now",
    tone: "accent",
    bar: "bg-admin-accent/15 border-admin-accent/50 text-admin-accent-text",
    line: "max-sm:bg-admin-accent",
  },
  upcoming: {
    label: "Approved",
    tone: "success",
    bar: "bg-secondary bg-sheen-soft shadow-glass-sm",
    line: "max-sm:bg-muted-foreground/60",
  },
  pending: {
    label: "Pending",
    tone: "warning",
    bar: "bg-warning-soft border-dashed border-warning-border",
    line: "max-sm:bg-warning",
  },
  done: {
    label: "Finished",
    tone: "neutral",
    bar: "bg-muted border-transparent text-muted-foreground",
    line: "max-sm:bg-muted-foreground/25",
  },
};

const dayLabel = (date: Date) => format(date, "EEE d MMM");
const when = (date: Date, time: string | null) =>
  time ? `${dayLabel(date)}, ${time}` : dayLabel(date);

/** The gear a rental takes: its own items, or its package's. */
const gearLines = (rental: Rental) =>
  rental.rentalItems.length > 0
    ? rental.rentalItems
    : (rental.gearPackage?.items ?? []);

/**
 * The Rentals admin calendar: approved and pending hires on a month grid, one
 * bar from collection day to return day, with a details popover on each bar.
 * Under the grid, what goes out and comes back on the selected day. On phones
 * the bars shrink to lines and the day list carries the detail.
 */
export function RentalCalendar({ rentals }: { rentals: Rental[] }) {
  const [today] = useState(() => startOfDay(new Date()));
  const [month, setMonth] = useState(() => startOfMonth(today));
  const [selected, setSelected] = useState(today);

  const hires = useMemo(() => toHires(rentals, today), [rentals, today]);
  const weeks = useMemo(() => {
    const days = eachDayOfInterval({
      start: startOfWeek(month, WEEK),
      end: endOfWeek(endOfMonth(month), WEEK),
    });
    return Array.from({ length: days.length / 7 }, (_, w) =>
      days.slice(w * 7, w * 7 + 7),
    );
  }, [month]);

  const showMonth = (next: Date) => {
    setMonth(next);
    setSelected(isSameMonth(next, today) ? today : next);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous month"
            onClick={() => showMonth(addMonths(month, -1))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next month"
            onClick={() => showMonth(addMonths(month, 1))}
          >
            <ChevronRight aria-hidden />
          </Button>
          <h2 className="ml-1 text-lg font-semibold">
            {format(month, "MMMM yyyy")}
          </h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => showMonth(startOfMonth(today))}
          >
            Today
          </Button>
        </div>
        <Legend />
      </div>

      <div className="bg-card overflow-hidden rounded-xl border">
        <div className="grid grid-cols-7 border-b">
          {weeks[0]!.map((day) => (
            <div
              key={day.getDay()}
              className="text-muted-foreground px-2 py-2 text-xs font-medium max-sm:text-center"
            >
              <span className="max-sm:hidden">{format(day, "EEE")}</span>
              <span className="sm:hidden">{format(day, "EEEEE")}</span>
            </div>
          ))}
        </div>
        {weeks.map((days) => (
          <Week
            key={days[0]!.getTime()}
            days={days}
            bars={weekBars(hires, days[0]!)}
            month={month}
            today={today}
            selected={selected}
            onSelect={setSelected}
          />
        ))}
      </div>

      <DayList day={selected} today={today} hires={hires} />
    </div>
  );
}

function Legend() {
  const swatch = "inline-block h-2.5 w-4 rounded-sm border";
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {(["out", "upcoming", "pending"] as const).map((state) => (
        <span key={state} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn(swatch, STATE[state].bar)} />
          {STATE[state].label}
        </span>
      ))}
      <span className="text-danger inline-flex items-center gap-1.5">
        <TriangleAlert className="size-3.5" aria-hidden />
        Would overbook
      </span>
    </div>
  );
}

/**
 * One week row. Each day is a button that fills its column and selects the
 * day; the bars sit over it in lanes, a lane per overlapping hire.
 */
function Week({
  days,
  bars,
  month,
  today,
  selected,
  onSelect,
}: {
  days: Date[];
  bars: WeekBar<Rental>[];
  month: Date;
  today: Date;
  selected: Date;
  onSelect: (day: Date) => void;
}) {
  const lanes = Math.max(2, ...bars.map((bar) => bar.lane + 1));
  return (
    <div
      className="grid grid-cols-7 border-b [--lane:0.5rem] last:border-b-0 sm:[--lane:1.75rem]"
      style={{
        gridTemplateRows: `2.25rem repeat(${lanes}, var(--lane)) 0.5rem`,
      }}
    >
      {days.map((day, column) => {
        const isSelected = isSameDay(day, selected);
        const isToday = isSameDay(day, today);
        return (
          <button
            key={day.getTime()}
            type="button"
            onClick={() => onSelect(day)}
            aria-pressed={isSelected}
            aria-label={`${format(day, "EEEE d MMMM")}${isToday ? ", today" : ""}`}
            style={{ gridColumn: column + 1, gridRow: "1 / -1" }}
            className={cn(
              "hover:bg-accent/60 flex items-start border-r p-1.5 text-left transition-colors last:border-r-0 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset max-sm:justify-center",
              !isSameMonth(day, month) && "bg-muted/40",
            )}
          >
            <span
              className={cn(
                "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs tabular-nums sm:text-sm",
                !isSameMonth(day, month) && "text-muted-foreground",
                isToday && "text-admin-accent-text font-semibold",
                isSelected &&
                  "bg-admin-accent bg-sheen-fill text-admin-accent-ink shadow-glass-sm font-semibold",
              )}
            >
              {day.getDate()}
              {day.getDate() === 1 ? (
                <span className="max-sm:hidden">
                  &nbsp;{format(day, "MMM")}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
      {bars.map((bar) => (
        <HireBar key={bar.hire.rental.id} bar={bar} />
      ))}
    </div>
  );
}

/** A hire's bar for one week, opening its details. Lines only on phones. */
function HireBar({ bar }: { bar: WeekBar<Rental> }) {
  const { rental, start, end, state } = bar.hire;
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`${rental.userName}, ${rental.useLocation ?? "no location"}, ${dayLabel(start)} to ${dayLabel(end)}, ${STATE[state].label}`}
        style={{
          gridColumn: `${bar.from + 1} / ${bar.to + 2}`,
          gridRow: bar.lane + 2,
        }}
        className={cn(
          "hover:glass-lift relative z-10 mx-1 my-px flex min-w-0 items-center gap-1.5 overflow-hidden rounded-md border px-2 text-left text-xs whitespace-nowrap transition-shadow focus-visible:ring-2 focus-visible:outline-none sm:my-0.5",
          "max-sm:pointer-events-none max-sm:rounded-full max-sm:border-0 max-sm:bg-none max-sm:px-0 max-sm:shadow-none",
          STATE[state].bar,
          STATE[state].line,
          rental.clash && "border-danger",
          bar.continuesBefore && "ml-0 rounded-l-none border-l-0",
          bar.continuesAfter && "mr-0 rounded-r-none border-r-0",
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5 max-sm:hidden">
          {rental.clash ? (
            <TriangleAlert className="text-danger size-3.5" aria-hidden />
          ) : null}
          <span className="font-semibold">{rental.userName}</span>
          {rental.useLocation ? (
            <span className="text-muted-foreground truncate">
              {rental.useLocation}
            </span>
          ) : null}
        </span>
        {state === "pending" ? (
          <span className="text-warning ml-auto font-medium max-sm:hidden">
            Pending
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3">
        <HireDetails hire={bar.hire} />
      </PopoverContent>
    </Popover>
  );
}

function HireDetails({ hire }: { hire: RentalHire }) {
  const { rental, start, end, state } = hire;
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{rental.userName}</p>
          <p className="text-muted-foreground text-sm">
            {rental.gearPackage?.name ?? "Individual items"}
          </p>
        </div>
        <StatusBadge tone={STATE[state].tone}>{STATE[state].label}</StatusBadge>
      </div>
      <ClashNote rental={rental} />
      <dl className="space-y-1.5 text-sm">
        <DetailRow label="Out" value={when(start, rental.collectionTime)} />
        <DetailRow label="Back" value={when(end, rental.returnTime)} />
        <DetailRow label="Where" value={rental.useLocation ?? "Not set yet"} />
        <DetailRow label="Contact" value={rental.phone ?? rental.contactInfo} />
        <DetailRow
          label="Payment"
          value={<HirePaymentCell rental={rental} />}
        />
      </dl>
      <Gear rental={rental} />
      <Button asChild variant="outline" size="sm">
        <Link href={`/admin/contracts/hire?rental=${rental.id}`}>
          <FileText aria-hidden />
          Hire agreement
        </Link>
      </Button>
    </>
  );
}

function Gear({ rental }: { rental: Rental }) {
  return (
    <div className="flex flex-wrap gap-1">
      {gearLines(rental).map((item) => (
        <PackageItemBadge
          key={item.id}
          quantity={item.quantity}
          itemName={item.gearItem.name}
          shortName={item.gearItem.shortName}
          description={item.gearItem.description}
          note={item.gearItem.note}
          className="text-[10px]"
        />
      ))}
    </div>
  );
}

function ClashNote({ rental }: { rental: Rental }) {
  if (!rental.clash) return null;
  return (
    <p className="text-danger flex items-start gap-1.5 text-xs">
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
      Approving overbooks {rental.clash.join(", ")}.
    </p>
  );
}

const DIRECTION = {
  out: { title: "Going out", icon: ArrowUpRight },
  back: { title: "Coming back", icon: ArrowDownLeft },
  away: { title: "Still out", icon: MoveHorizontal },
} as const;

/** What goes out, comes back and stays out on one day. */
function DayList({
  day,
  today,
  hires,
}: {
  day: Date;
  today: Date;
  hires: RentalHire[];
}) {
  const groups = {
    out: hires.filter((hire) => isSameDay(hire.start, day)),
    back: hires.filter((hire) => isSameDay(hire.end, day)),
    away: hires.filter((hire) => hire.start < day && hire.end > day),
  };
  const empty = Object.values(groups).every((group) => group.length === 0);

  return (
    <section aria-live="polite" className="space-y-1">
      <h3 className="font-semibold">
        {format(day, "EEEE d MMMM")}
        {isSameDay(day, today) ? (
          <span className="text-muted-foreground font-normal"> · Today</span>
        ) : null}
      </h3>
      {empty ? (
        <p className="text-muted-foreground text-sm">
          Nothing goes out or comes back.
        </p>
      ) : (
        (Object.keys(groups) as (keyof typeof groups)[]).map((key) =>
          groups[key].length > 0 ? (
            <div key={key}>
              <p className="text-muted-foreground mt-3 mb-1 text-xs font-medium">
                {DIRECTION[key].title}
              </p>
              {groups[key].map((hire) => (
                <DayRow key={hire.rental.id} hire={hire} direction={key} />
              ))}
            </div>
          ) : null,
        )
      )}
    </section>
  );
}

function DayRow({
  hire,
  direction,
}: {
  hire: RentalHire;
  direction: keyof typeof DIRECTION;
}) {
  const { rental, start, end, state } = hire;
  const Icon = DIRECTION[direction].icon;
  const time =
    direction === "out"
      ? rental.collectionTime
      : direction === "back"
        ? rental.returnTime
        : `Back ${dayLabel(end)}`;
  return (
    <div className="flex gap-3 border-t py-3">
      <span
        aria-hidden
        className={cn(
          "bg-muted grid size-8 shrink-0 place-items-center rounded-lg border",
          direction === "out" && "text-admin-accent-text",
          state === "pending" && "border-warning-border border-dashed",
        )}
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {/* The way into a hire's details on phones, where bars are lines. */}
          <Popover>
            <PopoverTrigger className="rounded-sm font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none">
              {rental.userName}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 space-y-3">
              <HireDetails hire={hire} />
            </PopoverContent>
          </Popover>
          {time ? (
            <span className="text-muted-foreground text-sm">{time}</span>
          ) : null}
          {state === "pending" ? (
            <StatusBadge tone="warning">Pending</StatusBadge>
          ) : null}
          <Link
            href={`/admin/contracts/hire?rental=${rental.id}`}
            aria-label={`Hire agreement for ${rental.userName}`}
            className="text-muted-foreground hover:text-foreground ml-auto"
          >
            <FileText className="size-4" aria-hidden />
          </Link>
        </div>
        <p className="flex items-center gap-1.5 text-sm">
          <MapPin className="text-muted-foreground size-3.5" aria-hidden />
          {rental.useLocation ?? (
            <span className="text-muted-foreground">No location yet</span>
          )}
          <span className="text-muted-foreground max-sm:hidden">
            · {dayLabel(start)} – {dayLabel(end)}
          </span>
        </p>
        {direction === "out" ? <Gear rental={rental} /> : null}
        <ClashNote rental={rental} />
      </div>
    </div>
  );
}
