"use client";

import { useRef } from "react";
import { Check, Minus, Plus } from "lucide-react";

import { guestDone, type DoorGuest } from "~/components/door/door-state";
import { cn } from "~/lib/utils";

/** Up to this many plus-ones get a circle each; past it, a stepper. */
const CIRCLES = 4;

/** How long a press has to be held to count as a long-press. */
const LONG_PRESS_MS = 500;

/**
 * One name on the guest list.
 *
 * The big circle is the guest; each small circle is one of their plus-ones,
 * so "Ana and one friend now, the other later" is two taps and the list shows
 * exactly who is still to come. Tapping a filled circle takes it back, for the
 * wrong-row tap that always happens on a busy night. Status is never colour
 * alone: a ticked guest also gets a check mark and a dimmed, struck-out name.
 */
export function GuestRow({
  guest,
  onArrived,
  onPlusOnesIn,
  onLongPress,
}: {
  guest: DoorGuest;
  onArrived: (arrived: boolean) => void;
  onPlusOnesIn: (count: number) => void;
  /** Edit or remove, kept off the plain tap so it can't happen by accident. */
  onLongPress?: () => void;
}) {
  const arrived = guest.arrivedAt != null;
  const done = guestDone(guest);
  const press = useLongPress(onLongPress);

  const sub =
    [
      guest.note,
      guest.plusOnes > 0
        ? `+${guest.plusOnes}${guest.plusOnesIn > 0 ? ` · ${guest.plusOnesIn} in` : ""}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ") || (arrived ? "In" : "Guest");

  return (
    <div className="flex items-center gap-3 border-b border-white/10 py-2.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={arrived}
        aria-label={`${guest.name} ${arrived ? "is in" : "not in yet"}`}
        onClick={() => onArrived(!arrived)}
        className={cn(
          "grid size-[38px] shrink-0 place-items-center rounded-full border-2",
          arrived ? "border-success bg-success text-black" : "border-white/40",
        )}
      >
        {arrived ? (
          <Check className="size-[18px]" strokeWidth={3} aria-hidden />
        ) : null}
      </button>

      <button
        type="button"
        onClick={() => {
          if (press.fired()) return;
          onArrived(!arrived);
        }}
        {...press.handlers}
        className="min-w-0 flex-1 space-y-0.5 text-left select-none"
      >
        <span
          className={cn(
            "block truncate text-[15px] font-semibold",
            done && "text-white/45 line-through",
          )}
        >
          {guest.name}
        </span>
        <span className="block truncate text-[13px] text-white/45">{sub}</span>
      </button>

      {guest.plusOnes === 0 ? null : guest.plusOnes <= CIRCLES ? (
        <div className="flex items-center gap-1.5">
          {Array.from({ length: guest.plusOnes }, (_, index) => {
            const number = index + 1;
            const on = number <= guest.plusOnesIn;
            return (
              <button
                key={number}
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={`Plus ${number}`}
                // Tapping a filled circle takes back that one and every one
                // after it; an empty one fills up to it.
                onClick={() => onPlusOnesIn(on ? index : number)}
                className={cn(
                  "t-label grid size-8 place-items-center rounded-full border-2 text-[9px]",
                  on
                    ? "border-success bg-success text-black"
                    : "border-white/20 text-white/65",
                )}
              >
                +{number}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <StepButton
            label="One fewer plus-one in"
            disabled={guest.plusOnesIn === 0}
            onClick={() => onPlusOnesIn(guest.plusOnesIn - 1)}
          >
            <Minus className="size-3.5" strokeWidth={3} aria-hidden />
          </StepButton>
          <span className="t-label min-w-[30px] text-center text-[11px] tabular-nums">
            {guest.plusOnesIn}/{guest.plusOnes}
          </span>
          <StepButton
            label="One more plus-one in"
            disabled={guest.plusOnesIn >= guest.plusOnes}
            onClick={() => onPlusOnesIn(guest.plusOnesIn + 1)}
          >
            <Plus className="size-3.5" strokeWidth={3} aria-hidden />
          </StepButton>
        </div>
      )}
    </div>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-full border-2 border-white/20 disabled:opacity-35"
    >
      {children}
    </button>
  );
}

/**
 * Press and hold, for phones, plus right-click for a mouse. `fired()` tells
 * the click that follows a long-press to stand down.
 */
function useLongPress(onLongPress: (() => void) | undefined) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  return {
    fired: () => {
      const was = fired.current;
      fired.current = false;
      return was;
    },
    handlers: onLongPress
      ? {
          onPointerDown: () => {
            fired.current = false;
            cancel();
            timer.current = setTimeout(() => {
              fired.current = true;
              onLongPress();
            }, LONG_PRESS_MS);
          },
          onPointerUp: cancel,
          onPointerLeave: cancel,
          onPointerCancel: cancel,
          onContextMenu: (event: React.MouseEvent) => {
            // Phones fire this on a long-press too; only act once.
            event.preventDefault();
            cancel();
            if (fired.current) return;
            fired.current = true;
            onLongPress();
          },
        }
      : {},
  };
}
