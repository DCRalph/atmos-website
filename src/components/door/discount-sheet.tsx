"use client";

import { useState } from "react";
import { Delete } from "lucide-react";

import { Button } from "~/components/site/ui";
import { Caption, Chips, Sheet, SheetLink } from "~/components/door/ui";
import {
  DOOR_DISCOUNT_REASONS,
  doorSaleTotalCents,
  formatDollars,
  type DoorAdjustment,
  type DoorDiscount,
} from "~/lib/ticketing/door-discount";

type Kind = DoorAdjustment["kind"];

const KINDS = [
  ["percent", "% off"],
  ["amount", "$ off"],
  ["price", "Set total"],
] as const;

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"];

/**
 * A keypad for any discount, or for the Custom amount tile.
 *
 * As a discount it takes three ways of saying the same thing, because the
 * door says all three: "ten percent off", "five dollars off", "just charge
 * them fifteen". With `custom` it is one ticket at whatever is typed, above
 * the ticket price as readily as below it. Either way the total is shown live,
 * from the same function the server charges by, and a reason is one tap and
 * goes on the order.
 */
export function DiscountSheet({
  subtotalCents,
  initial,
  allowFree,
  custom = false,
  onApply,
  onClose,
}: {
  subtotalCents: number;
  initial: DoorDiscount | null;
  /** Managers only: a total of nothing. */
  allowFree: boolean;
  /** The Custom amount keypad rather than a discount. */
  custom?: boolean;
  onApply: (discount: DoorDiscount | null) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>(
    custom ? "custom" : (initial?.adjustment.kind ?? "price"),
  );
  const [digits, setDigits] = useState(() => initialDigits(initial));
  const [reason, setReason] = useState<string | null>(initial?.reason ?? null);

  const adjustment = toAdjustment(kind, digits);
  const total = doorSaleTotalCents(subtotalCents, adjustment);
  const tooFree =
    adjustment != null &&
    total === 0 &&
    (custom || subtotalCents > 0) &&
    !allowFree;
  // A discounted total above the price is not a discount, so say so rather
  // than quietly clamping to the price.
  const overPrice =
    adjustment?.kind === "price" && adjustment.cents > subtotalCents;
  const problem = tooFree
    ? "Only a manager can make it free"
    : overPrice
      ? `More than ${formatDollars(subtotalCents)}. Use Custom amount to charge more`
      : null;
  const ready =
    adjustment != null && problem == null && (custom || total < subtotalCents);

  const press = (key: string) =>
    setDigits((current) => {
      if (key === "del") return current.slice(0, -1);
      if (key === "." && (kind === "percent" || current.includes(".")))
        return current;
      const [, decimals] = current.split(".");
      if (decimals !== undefined && decimals.length >= 2) return current;
      const next = current === "0" && key !== "." ? key : current + key;
      return next.length > 7 ? current : next;
    });

  return (
    <Sheet label={custom ? "Custom amount" : "Discount"} onClose={onClose}>
      <div className="space-y-3 overflow-y-auto p-4">
        <div className="flex items-center justify-between">
          <SheetLink onClick={onClose}>Cancel</SheetLink>
          {initial ? (
            <SheetLink
              onClick={() => {
                onApply(null);
                onClose();
              }}
            >
              {custom ? "Clear" : "Remove discount"}
            </SheetLink>
          ) : null}
        </div>

        {custom ? (
          <p className="t-display text-[17px]">Custom amount</p>
        ) : (
          <Chips
            options={KINDS}
            value={kind}
            onChange={(next) => {
              setKind(next);
              setDigits("");
            }}
          />
        )}

        <div className="py-3 text-center">
          <p className="t-display truncate text-[56px] leading-none tabular-nums">
            {kind === "percent" ? `${digits || "0"}%` : `$${digits || "0"}`}
          </p>
          {problem ? (
            <Caption className="text-danger mt-2">{problem}</Caption>
          ) : custom ? (
            <Caption className="mt-2">One ticket at this price</Caption>
          ) : (
            <Caption className="mt-2">
              {formatDollars(subtotalCents)} →{" "}
              <span className="text-white">{formatDollars(total)}</span>
            </Caption>
          )}
        </div>

        <Chips
          bleed
          options={DOOR_DISCOUNT_REASONS.map(
            (value) => [value, value] as const,
          )}
          value={reason}
          onChange={setReason}
        />

        <div className="grid grid-cols-3 gap-2">
          {KEYS.map((key) => (
            <button
              key={key}
              type="button"
              aria-label={key === "del" ? "Delete" : key}
              onClick={() => press(key)}
              className="t-display grid h-14 place-items-center rounded-xl bg-white/[0.06] text-[24px] active:bg-white/15"
            >
              {key === "del" ? (
                <Delete className="size-[22px]" aria-hidden />
              ) : (
                key
              )}
            </button>
          ))}
        </div>

        <Button
          size="lg"
          className="w-full"
          disabled={!ready}
          onClick={() => {
            if (!adjustment) return;
            onApply({ adjustment, reason: reason ?? "Other" });
            onClose();
          }}
        >
          Charge {formatDollars(total)}
        </Button>
      </div>
    </Sheet>
  );
}

/** The keypad's text as an adjustment, or null while it means nothing yet. */
function toAdjustment(kind: Kind, digits: string): DoorAdjustment | null {
  if (!digits) return null;
  const number = Number(digits);
  if (!Number.isFinite(number)) return null;
  const cents = Math.round(number * 100);
  switch (kind) {
    case "percent":
      return number > 0
        ? { kind, basisPoints: Math.min(10_000, Math.round(number * 100)) }
        : null;
    case "amount":
      return number > 0 ? { kind, cents } : null;
    case "price":
    case "custom":
      return { kind, cents };
  }
}

function initialDigits(initial: DoorDiscount | null): string {
  if (!initial) return "";
  const { adjustment } = initial;
  return adjustment.kind === "percent"
    ? String(adjustment.basisPoints / 100)
    : String(adjustment.cents / 100);
}
