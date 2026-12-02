import "server-only";

import type Stripe from "stripe";

import { db } from "~/server/db";
import { publish } from "~/server/notify";
import { formatDollars } from "~/lib/ticketing/door-discount";

/** The metadata `door.createSaleIntent` puts on a Tap to Pay intent. */
export const DOOR_TAP_TO_PAY_CHANNEL = "door-tap-to-pay";

/**
 * How long the app gets to show the decline itself before a push is sent.
 * The app records every decline it sees as a receipt (`recordDeclinedSale`),
 * usually within a second or two of Stripe's answer.
 */
const APP_GRACE_MS = 20_000;

/**
 * Tell the staffer a door card payment was not approved, when their app did
 * not get to show them (App Review checklist 5.12).
 *
 * A tap is answered inside the app, but the app can be closed, killed or out
 * of signal between the card being read and Stripe's answer. Stripe still
 * decides, and its answer only reaches us here. If the app had seen it, it
 * would have written a declined receipt for the intent; with none after the
 * grace period, the person who started the sale is pushed, so they know the
 * customer has not paid and has no ticket.
 *
 * Run after the webhook has answered (`after`), never inline: the wait would
 * otherwise hold Stripe's request open.
 */
export async function notifyUnseenDoorDecline(
  intent: Stripe.PaymentIntent,
): Promise<void> {
  if (intent.metadata?.channel !== DOOR_TAP_TO_PAY_CHANNEL) return;
  // A cancel is the app (or the hold expiring) giving up, not a decline.
  if (intent.status === "canceled" || !intent.last_payment_error) return;

  const userId = intent.metadata.soldByUserId;
  const eventId = intent.metadata.eventId;
  if (!userId || !eventId) return;

  await new Promise((resolve) => setTimeout(resolve, APP_GRACE_MS));

  const seen = await db.doorPaymentReceipt.findFirst({
    where: { paymentIntentId: intent.id },
    select: { id: true },
  });
  if (seen) return;

  const order = intent.metadata.orderNumber
    ? `Order ${intent.metadata.orderNumber}`
    : "A door sale";

  await publish(
    {
      topic: "door",
      title: "Card not approved",
      message: `${order}, ${formatDollars(intent.amount)}: the card was declined, so no ticket was issued. Ask for another card or take cash.`,
      priority: 4,
      tags: [],
      click: `/(door)/${eventId}/sell`,
    },
    {
      source: "ticketing",
      audience: { kind: "users", userIds: [userId] },
    },
  );
}
