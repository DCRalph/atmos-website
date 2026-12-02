/**
 * Money off a door sale, or a price the door sets itself.
 *
 * Shared by the sell screen and the router (which validates the shape with
 * `doorDiscountSchema` in the door router): the phone shows the total this
 * works out, and the server works it out again from the same inputs rather
 * than trusting a number from the client. That way the price on the screen and
 * the price charged can never drift apart.
 *
 * - `percent` takes basis points off (1000 = 10%).
 * - `amount` takes a fixed number of cents off.
 * - `price` sets what the whole sale costs, for "just charge them $15".
 * - `custom` is the Custom amount tile: one ticket at whatever price the door
 *   types, above the tier's price as well as below it. The server prices the
 *   ticket at that amount rather than discounting it, so it is only valid on a
 *   sale of exactly one ticket.
 *
 * The first three are always a discount: a set price above the tiers' own
 * total is clamped to it. Charging more is what `custom` is for.
 */
export type DoorAdjustment =
  | { kind: "percent"; basisPoints: number }
  | { kind: "amount"; cents: number }
  | { kind: "price"; cents: number }
  | { kind: "custom"; cents: number };

/** Why the price changed, kept on the order so the takings make sense later. */
export const DOOR_DISCOUNT_REASONS = [
  "Industry",
  "Late entry",
  "Friend",
  "Other",
] as const;

export type DoorDiscount = { adjustment: DoorAdjustment; reason: string };

/**
 * Cents taken off `subtotalCents`, between nothing and all of it. A `custom`
 * price is not a discount (the ticket is priced at it instead), so nothing.
 */
export function doorDiscountCents(
  subtotalCents: number,
  adjustment: DoorAdjustment,
): number {
  if (adjustment.kind === "custom") return 0;
  const off =
    adjustment.kind === "percent"
      ? Math.round((subtotalCents * adjustment.basisPoints) / 10_000)
      : adjustment.kind === "amount"
        ? adjustment.cents
        : subtotalCents - adjustment.cents;
  return Math.max(0, Math.min(subtotalCents, off));
}

/** What a door sale comes to once its adjustment, if any, is applied. */
export function doorSaleTotalCents(
  subtotalCents: number,
  adjustment: DoorAdjustment | null | undefined,
): number {
  if (!adjustment) return subtotalCents;
  if (adjustment.kind === "custom") return adjustment.cents;
  return subtotalCents - doorDiscountCents(subtotalCents, adjustment);
}

/** The chip or summary line for an adjustment: "10% off", "$5 off", "$15". */
export function doorAdjustmentLabel(adjustment: DoorAdjustment): string {
  switch (adjustment.kind) {
    case "percent":
      return `${adjustment.basisPoints / 100}% off`;
    case "amount":
      return `${formatDollars(adjustment.cents)} off`;
    case "price":
      return adjustment.cents === 0
        ? "Free"
        : `Set to ${formatDollars(adjustment.cents)}`;
    case "custom":
      return `Custom ${formatDollars(adjustment.cents)}`;
  }
}

/** `$5`, `$5.50`: whole dollars drop their cents, as the door says them. */
export function formatDollars(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}
