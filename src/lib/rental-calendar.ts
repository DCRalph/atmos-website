import { addDays, differenceInCalendarDays, startOfDay } from "date-fns";

/**
 * Where a hire stands today. Pending is undecided; the rest are approved:
 * upcoming has not gone out yet, out is with the hirer now, done is back.
 * Rejected hires never reach the calendar.
 */
export type HireState = "pending" | "upcoming" | "out" | "done";

/** A hire on the calendar: its first and last day as local midnights. */
export type Hire<T> = {
  rental: T;
  start: Date;
  end: Date;
  state: HireState;
};

type RentalDates = {
  status: "PENDING" | "APPROVED" | "REJECTED";
  startDate: Date;
  endDate: Date;
};

/**
 * Turns rentals into calendar hires, earliest first and longest first on a
 * tie so long bars take the top lanes. The booking form stores each date as
 * the hirer's local midnight, so local days are the days they picked.
 */
export function toHires<T extends RentalDates>(
  rentals: T[],
  today: Date,
): Hire<T>[] {
  const day = startOfDay(today);
  return rentals
    .filter((rental) => rental.status !== "REJECTED")
    .map((rental) => {
      const start = startOfDay(rental.startDate);
      const end = startOfDay(rental.endDate);
      const state: HireState =
        rental.status === "PENDING"
          ? "pending"
          : end < day
            ? "done"
            : start <= day
              ? "out"
              : "upcoming";
      return { rental, start, end, state };
    })
    .sort(
      (a, b) =>
        a.start.getTime() - b.start.getTime() ||
        b.end.getTime() - a.end.getTime(),
    );
}

/** One hire's bar within a week row. Columns run 0 (Monday) to 6. */
export type WeekBar<T> = {
  hire: Hire<T>;
  from: number;
  to: number;
  lane: number;
  /** The hire carries on from the week before or into the next. */
  continuesBefore: boolean;
  continuesAfter: boolean;
};

/**
 * Lays out the bars for the week starting `weekStart`, each in the first lane
 * free from its first column. Expects hires in `toHires` order.
 */
export function weekBars<T>(hires: Hire<T>[], weekStart: Date): WeekBar<T>[] {
  const weekEnd = addDays(weekStart, 6);
  const laneEnds: number[] = [];
  return hires
    .filter((hire) => hire.start <= weekEnd && hire.end >= weekStart)
    .map((hire) => {
      const from = Math.max(0, differenceInCalendarDays(hire.start, weekStart));
      const to = Math.min(6, differenceInCalendarDays(hire.end, weekStart));
      let lane = laneEnds.findIndex((end) => end < from);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = to;
      return {
        hire,
        from,
        to,
        lane,
        continuesBefore: hire.start < weekStart,
        continuesAfter: hire.end > weekEnd,
      };
    });
}
