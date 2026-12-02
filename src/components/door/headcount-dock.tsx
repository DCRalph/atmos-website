"use client";

import { Minus } from "lucide-react";

import { useDoorSummary, useHeadcountTap } from "~/components/door/door-state";

/**
 * How many people are inside, with a button for somebody leaving.
 *
 * The number is the whole room: admitted tickets and guests ticked in, less
 * the presses of minus, shared by every door phone. Arrivals only count
 * through a scan or the guest list, so there is no plus: a count nobody can
 * inflate with a stray tap. The button is wide so a thumb on a busy line can
 * find it without looking.
 */
export function HeadcountDock({
  eventId,
  deviceLabel,
}: {
  eventId: string;
  deviceLabel: string;
}) {
  const summary = useDoorSummary(eventId);
  const tap = useHeadcountTap(eventId, deviceLabel);
  const inside = summary.data?.inside ?? 0;
  const out = summary.data?.tappedOut ?? 0;

  return (
    <div className="glass-dark flex items-center rounded-full p-[5px]">
      <button
        type="button"
        aria-label="Someone left"
        disabled={inside === 0}
        onClick={() => tap(-1)}
        className="border-info bg-info-soft text-info grid h-12 w-16 place-items-center rounded-full border transition-opacity active:opacity-60 disabled:opacity-35"
      >
        <Minus className="size-[22px]" strokeWidth={2.75} aria-hidden />
      </button>
      <div className="flex-1 text-center" aria-live="polite">
        <p className="t-display text-[24px] leading-[26px] tabular-nums">
          {inside}
        </p>
        <p className="t-label mt-0.5 text-[9px] text-white/45">
          Inside{out > 0 ? ` · ${out} out` : ""}
        </p>
      </div>
      {/* Keeps the count centred where the plus used to be. */}
      <div className="w-16" aria-hidden />
    </div>
  );
}
