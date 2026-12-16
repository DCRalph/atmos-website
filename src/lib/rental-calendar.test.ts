import { describe, expect, test } from "bun:test";
import { toHires, weekBars } from "./rental-calendar";

const day = (d: number) => new Date(2026, 11, d);
const rental = (
  id: string,
  start: number,
  end: number,
  status: "PENDING" | "APPROVED" | "REJECTED" = "APPROVED",
) => ({ id, status, startDate: day(start), endDate: day(end) });

describe("toHires", () => {
  test("states follow today, and rejected hires are left off", () => {
    const hires = toHires(
      [
        rental("done", 10, 12),
        rental("out", 15, 17),
        rental("upcoming", 20, 21),
        rental("pending", 15, 16, "PENDING"),
        rental("rejected", 15, 16, "REJECTED"),
      ],
      new Date(2026, 11, 17, 15, 30),
    );
    expect(hires.map((h) => [h.rental.id, h.state])).toEqual([
      ["done", "done"],
      ["out", "out"],
      ["pending", "pending"],
      ["upcoming", "upcoming"],
    ]);
  });
});

describe("weekBars", () => {
  // Monday 14 December 2026.
  const monday = day(14);

  test("clips hires to the week and reuses a lane once it is free", () => {
    const bars = weekBars(
      toHires(
        [
          rental("long", 11, 16),
          rental("overlap", 15, 22),
          rental("after", 18, 19),
        ],
        day(1),
      ),
      monday,
    );
    expect(
      bars.map((b) => [
        b.hire.rental.id,
        b.from,
        b.to,
        b.lane,
        b.continuesBefore,
        b.continuesAfter,
      ]),
    ).toEqual([
      ["long", 0, 2, 0, true, false],
      ["overlap", 1, 6, 1, false, true],
      ["after", 4, 5, 0, false, false],
    ]);
  });
});
