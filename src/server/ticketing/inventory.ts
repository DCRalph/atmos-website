import "server-only";

import {
  type Prisma,
  TicketEventStatus,
  TicketOrderStatus,
  TicketStatus,
} from "~Prisma/client";

import { db } from "~/server/db";
import { stopUnpaidPayment } from "~/server/ticketing/payments";
import {
  moveUnsoldToDoor,
  onlineSalesCloseAt,
  remainingInTier,
  tierUnavailableReason,
  type SaleChannel,
} from "~/lib/ticketing/tiers";
import {
  compReservation,
  ticketCount,
  toAllocationBudget,
  type AllocationBudget,
} from "~/lib/ticketing/capacity";

/**
 * Inventory: the one place that decides whether a ticket can be sold.
 *
 * `TicketTier.soldCount` and `heldCount` are denormalised so the public buy
 * panel can render remaining counts without aggregating the ticket table on
 * every page view. Correctness comes from doing every mutation inside
 * `withEventInventoryLock`, which takes `FOR UPDATE` on the event's tier rows
 * first. That serialises concurrent checkouts for a single event, which is the
 * behaviour you want when 400 people hit "buy" on a drop at the same second —
 * a short queue is much better than an oversell.
 *
 * Locking every tier of the event (rather than only the ones being bought)
 * also keeps the event-wide `capacity` check honest, and ordering the lock by
 * `id` removes any chance of two transactions deadlocking on each other.
 *
 * Every counter here is in tickets. An order line is in purchases, so a group
 * tier's line moves the counters by `quantity * groupSize` — see `ticketCount`.
 */

type Tx = Prisma.TransactionClient;

export {
  moveUnsoldToDoor,
  onlineSalesCloseAt,
  remainingInTier,
  tierUnavailableReason,
  type TierUnavailableReason,
} from "~/lib/ticketing/tiers";

/**
 * Tickets already committed against the event-wide capacity cap.
 * Sold + held across every tier.
 */
export function committedAgainstCapacity(
  tiers: readonly { soldCount: number; heldCount: number }[],
): number {
  return tiers.reduce((sum, t) => sum + t.soldCount + t.heldCount, 0);
}

/**
 * Comp tickets standing against the cap.
 *
 * Comps are minted rather than drawn, so they appear in no tier counter and
 * have to be counted from the ticket table. They are still people in the room:
 * comping fifty into a three-hundred-capacity venue leaves the public two
 * hundred and fifty, not three hundred.
 */
export async function compCountForEvent(
  tx: Tx,
  eventId: string,
): Promise<number> {
  return tx.ticket.count({
    where: { eventId, isComp: true, status: TicketStatus.VALID },
  });
}

/**
 * Everyone the event is currently committed to: sold, held, and given away.
 *
 * The one definition of "how full is this", shared by the capacity check, the
 * sold-out sweep and the comp accounting, so a number shown in the admin panel
 * is the same number the checkout enforces.
 *
 * `headcount` is people actually holding a seat. `committed` is what the public
 * can no longer buy: it counts the comp allowance in full even before the comps
 * are issued, so sales stop short of the seats set aside for the guest list.
 */
export async function eventHeadcount(
  tx: Tx,
  eventId: string,
): Promise<{
  headcount: number;
  fromTiers: number;
  comps: number;
  compsReserved: number;
  committed: number;
}> {
  const [event, tiers, comps] = await Promise.all([
    tx.ticketEvent.findUniqueOrThrow({
      where: { id: eventId },
      select: { compAllowance: true },
    }),
    tx.ticketTier.findMany({
      where: { eventId },
      select: { soldCount: true, heldCount: true },
    }),
    compCountForEvent(tx, eventId),
  ]);

  const fromTiers = committedAgainstCapacity(tiers);
  const compsReserved = compReservation(event.compAllowance, comps);
  return {
    headcount: fromTiers + comps,
    fromTiers,
    comps,
    compsReserved,
    committed: fromTiers + compsReserved,
  };
}

// ------------------------------------------------------------ planning a room

/**
 * The event's cap, as the tier editor has to see it.
 *
 * The arithmetic itself lives in `~/lib/ticketing/capacity` so the admin form
 * can run it against what somebody is typing; this is only the read that gets
 * the numbers out of the database.
 *
 * Tier allocations are counted whether or not the tier is currently on sale: a
 * paused tier is a switch away from selling, and a plan that only adds up while
 * something is switched off is not a plan.
 */
export async function allocationBudget(
  eventId: string,
  client: Tx = db,
): Promise<AllocationBudget> {
  const [event, tiers, comps] = await Promise.all([
    client.ticketEvent.findUniqueOrThrow({
      where: { id: eventId },
      select: { capacity: true, compAllowance: true },
    }),
    client.ticketTier.findMany({
      where: { eventId },
      select: { allocation: true },
    }),
    compCountForEvent(client, eventId),
  ]);

  return toAllocationBudget({
    capacity: event.capacity,
    allocated: tiers.reduce((sum, tier) => sum + tier.allocation, 0),
    comps,
    compAllowance: event.compAllowance,
  });
}

/**
 * Run `fn` with the event's tier rows locked, having first released any holds
 * that have timed out. Every write to `soldCount`/`heldCount` must go through
 * here.
 */
export async function withEventInventoryLock<T>(
  eventId: string,
  fn: (tx: Tx) => Promise<T>,
  options?: { timeout?: number },
): Promise<T> {
  const stopped = await stopLapsedPayments(eventId);

  return db.$transaction(
    async (tx) => {
      // Ordering by id makes the lock acquisition order deterministic, so two
      // concurrent transactions can never hold half of each other's rows.
      await tx.$queryRaw`
        SELECT id FROM "ticket_tier"
        WHERE "eventId" = ${eventId}
        ORDER BY id
        FOR UPDATE
      `;

      await releaseExpiredHolds(tx, eventId, stopped);

      return fn(tx);
    },
    // Long enough to survive a slow Stripe round trip on a cold lambda.
    // Bulk link issuance can mint hundreds of rows and needs more time.
    { timeout: options?.timeout ?? 15_000 },
  );
}

/**
 * Cancel the PaymentIntents on this event's lapsed holds, and return the orders
 * whose payment is now dead and so can be expired.
 *
 * Runs before the lock, so the Stripe round trip never sits inside a
 * transaction. An order Stripe has charged, is still charging, or couldn't be
 * asked about is left out: it stays PENDING with its seats held, for the
 * webhook (or the cron rescue) to issue, or for the next sweep to try again.
 */
async function stopLapsedPayments(eventId: string): Promise<string[]> {
  const lapsed = await db.ticketOrder.findMany({
    where: {
      eventId,
      status: TicketOrderStatus.PENDING,
      expiresAt: { lt: new Date() },
      stripePaymentIntentId: { not: null },
    },
    select: { id: true, stripePaymentIntentId: true },
    take: 25,
  });

  const stopped = await Promise.all(
    lapsed.map(async (order) => {
      try {
        return (await stopUnpaidPayment(order.stripePaymentIntentId))
          ? order.id
          : null;
      } catch (cause) {
        console.error(
          `[ticketing] couldn't stop payment on ${order.id}`,
          cause,
        );
        return null;
      }
    }),
  );
  return stopped.filter((id) => id !== null);
}

/**
 * Expire `PENDING` orders past their hold and give the inventory back.
 *
 * Called at the top of every locked section, so stock frees itself under load
 * without waiting for the cron sweep. An order with a PaymentIntent is only
 * expired once `stopLapsedPayments` has cancelled it (`stoppedPayments`), so a
 * buyer can never pay for seats that went back on sale. Returns the number of
 * orders expired.
 */
export async function releaseExpiredHolds(
  tx: Tx,
  eventId: string,
  stoppedPayments: readonly string[] = [],
): Promise<number> {
  const now = new Date();

  const expired = await tx.ticketOrder.findMany({
    where: {
      eventId,
      status: TicketOrderStatus.PENDING,
      expiresAt: { lt: now },
      OR: [
        { stripePaymentIntentId: null },
        { id: { in: [...stoppedPayments] } },
      ],
    },
    select: {
      id: true,
      items: { select: { tierId: true, quantity: true, groupSize: true } },
    },
  });

  if (expired.length === 0) return 0;

  const releasedByTier = new Map<string, number>();
  for (const order of expired) {
    for (const item of order.items) {
      releasedByTier.set(
        item.tierId,
        (releasedByTier.get(item.tierId) ?? 0) + ticketCount([item]),
      );
    }
  }

  await tx.ticketOrder.updateMany({
    where: { id: { in: expired.map((o) => o.id) } },
    data: { status: TicketOrderStatus.EXPIRED, expiresAt: null },
  });

  for (const [tierId, quantity] of releasedByTier) {
    await tx.ticketTier.update({
      where: { id: tierId },
      // `max(0, ...)` guard lives in the reconcile job; a decrement below zero
      // here would mean a bug elsewhere, and clamping would hide it.
      data: { heldCount: { decrement: quantity } },
    });
  }

  return expired.length;
}

export class InventoryError extends Error {
  constructor(
    message: string,
    readonly code:
      | "TIER_NOT_FOUND"
      | "TIER_UNAVAILABLE"
      | "INSUFFICIENT_STOCK"
      | "EVENT_CAPACITY"
      | "MAX_PER_ORDER",
    readonly tierId?: string,
  ) {
    super(message);
    this.name = "InventoryError";
  }
}

/** `quantity` is purchases: a group tier's single purchase is several tickets. */
export type RequestedLine = { tierId: string; quantity: number };

/**
 * Validate a basket against live stock and take the holds.
 *
 * Must be called inside `withEventInventoryLock`. Throws `InventoryError` if
 * anything is unavailable, which the caller turns into a user-facing message.
 */
export async function holdInventory(
  tx: Tx,
  {
    eventId,
    lines,
    unlockedHiddenTiers = [],
    channel = "ONLINE",
    now = new Date(),
  }: {
    eventId: string;
    lines: RequestedLine[];
    unlockedHiddenTiers?: readonly string[];
    /** The door sells its own allocation; online sells everything else. */
    channel?: SaleChannel;
    now?: Date;
  },
): Promise<void> {
  const event = await tx.ticketEvent.findUniqueOrThrow({
    where: { id: eventId },
    select: {
      capacity: true,
      maxTicketsPerOrder: true,
      salesCloseAt: true,
      doorsAt: true,
      startsAt: true,
    },
  });

  const rows = await tx.ticketTier.findMany({
    where: { eventId },
    select: {
      id: true,
      name: true,
      sortOrder: true,
      allocation: true,
      soldCount: true,
      heldCount: true,
      groupSize: true,
      isActive: true,
      isHidden: true,
      releaseAfterPrevious: true,
      salesChannel: true,
      salesStartAt: true,
      salesEndAt: true,
      maxPerOrder: true,
    },
  });
  const tiers = moveUnsoldToDoor(rows, onlineSalesCloseAt(event), now);
  const byId = new Map(tiers.map((t) => [t.id, t]));

  // The per-order cap is people, so a group of four uses four of it.
  const totalRequested = ticketCount(
    lines.map((line) => ({
      quantity: line.quantity,
      groupSize: byId.get(line.tierId)?.groupSize ?? 1,
    })),
  );
  // Tickets per tier, so a tier waiting on the one above opens for an order
  // that takes the last of it.
  const basket: Record<string, number> = {};
  for (const line of lines) {
    basket[line.tierId] =
      (basket[line.tierId] ?? 0) +
      line.quantity * (byId.get(line.tierId)?.groupSize ?? 1);
  }

  if (totalRequested > event.maxTicketsPerOrder) {
    throw new InventoryError(
      `You can buy at most ${event.maxTicketsPerOrder} tickets in one order.`,
      "MAX_PER_ORDER",
    );
  }

  for (const line of lines) {
    const tier = byId.get(line.tierId);
    if (!tier) {
      throw new InventoryError(
        "That ticket type is no longer available.",
        "TIER_NOT_FOUND",
        line.tierId,
      );
    }

    const reason = tierUnavailableReason(tier, now, {
      tiers,
      basket,
      unlockedHiddenTiers,
      channel,
    });
    if (reason && reason !== "SOLD_OUT") {
      throw new InventoryError(
        reason === "NOT_SOLD_HERE"
          ? channel === "DOOR"
            ? `${tier.name} is only sold online.`
            : `${tier.name} is only sold at the door.`
          : reason === "NOT_ON_SALE_YET" || reason === "WAITING_FOR_PREVIOUS"
            ? `${tier.name} is not on sale yet.`
            : `${tier.name} is no longer on sale.`,
        "TIER_UNAVAILABLE",
        tier.id,
      );
    }

    if (line.quantity > tier.maxPerOrder) {
      throw new InventoryError(
        `You can buy at most ${tier.maxPerOrder} × ${tier.name} in one order.`,
        "MAX_PER_ORDER",
        tier.id,
      );
    }

    const remaining = Math.floor(remainingInTier(tier) / tier.groupSize);
    if (remaining < line.quantity) {
      throw new InventoryError(
        remaining === 0
          ? `${tier.name} just sold out.`
          : `Only ${remaining} × ${tier.name} left.`,
        "INSUFFICIENT_STOCK",
        tier.id,
      );
    }
  }

  if (event.capacity !== null) {
    // Comps are in the room too, and so is the allowance kept for them, so
    // both come off what is left to sell.
    const { committed } = await eventHeadcount(tx, eventId);
    if (committed + totalRequested > event.capacity) {
      const left = Math.max(0, event.capacity - committed);
      throw new InventoryError(
        left === 0
          ? "This event just sold out."
          : `Only ${left} tickets left for this event.`,
        "EVENT_CAPACITY",
      );
    }
  }

  for (const line of lines) {
    const groupSize = byId.get(line.tierId)?.groupSize ?? 1;
    await tx.ticketTier.update({
      where: { id: line.tierId },
      data: {
        heldCount: { increment: ticketCount([{ ...line, groupSize }]) },
      },
    });
  }
}

/**
 * Take an order's seats back after its hold lapsed, for a payment that landed
 * late. Must be called inside `withEventInventoryLock`.
 *
 * Only stock and the event cap are checked, not whether the tier is still on
 * sale: the buyer was sold these at checkout, and a tier that has closed since
 * is no reason to refund them. Returns false, holding nothing, if the room has
 * gone or the event has been cancelled.
 */
export async function reclaimHold(
  tx: Tx,
  eventId: string,
  items: readonly { tierId: string; quantity: number; groupSize: number }[],
): Promise<boolean> {
  const [event, tiers] = await Promise.all([
    tx.ticketEvent.findUniqueOrThrow({
      where: { id: eventId },
      select: { status: true, capacity: true },
    }),
    tx.ticketTier.findMany({
      where: { eventId },
      select: { id: true, allocation: true, soldCount: true, heldCount: true },
    }),
  ]);
  if (event.status === TicketEventStatus.CANCELLED) return false;

  const byId = new Map(tiers.map((t) => [t.id, t]));
  const fits = items.every((item) => {
    const tier = byId.get(item.tierId);
    return tier !== undefined && remainingInTier(tier) >= ticketCount([item]);
  });
  if (!fits) return false;

  if (event.capacity !== null) {
    const { committed } = await eventHeadcount(tx, eventId);
    if (committed + ticketCount(items) > event.capacity) return false;
  }

  for (const item of items) {
    await tx.ticketTier.update({
      where: { id: item.tierId },
      data: { heldCount: { increment: ticketCount([item]) } },
    });
  }
  return true;
}

/**
 * Turn an order's holds into sales. Called exactly once per order, at the
 * moment tickets are issued.
 */
export async function commitHold(
  tx: Tx,
  items: readonly { tierId: string; quantity: number; groupSize: number }[],
): Promise<void> {
  for (const item of items) {
    const tickets = ticketCount([item]);
    await tx.ticketTier.update({
      where: { id: item.tierId },
      data: {
        heldCount: { decrement: tickets },
        soldCount: { increment: tickets },
      },
    });
  }
}

/** Give back an order's holds without selling — abandoned or failed payment. */
export async function releaseHold(
  tx: Tx,
  items: readonly { tierId: string; quantity: number; groupSize: number }[],
): Promise<void> {
  for (const item of items) {
    await tx.ticketTier.update({
      where: { id: item.tierId },
      data: { heldCount: { decrement: ticketCount([item]) } },
    });
  }
}

/**
 * Return a refunded/voided ticket's seat to the pool.
 */
export async function returnToStock(
  tx: Tx,
  tierId: string,
  quantity = 1,
): Promise<void> {
  await tx.ticketTier.update({
    where: { id: tierId },
    data: { soldCount: { decrement: quantity } },
  });
}

/**
 * Increment sold count without a prior hold.
 *
 * Used by admin-issued ticket links, which mint immediately rather than
 * reserving through checkout. Must still run inside `withEventInventoryLock`.
 */
export async function recordDirectSale(
  tx: Tx,
  tierId: string,
  quantity: number,
): Promise<void> {
  await tx.ticketTier.update({
    where: { id: tierId },
    data: { soldCount: { increment: quantity } },
  });
}
