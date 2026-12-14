import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { resolveLinkTags } from "~/server/link-tags";
import { sumDoorTotals } from "~/lib/ticketing/door-totals";

import { env } from "~/env";
import {
  eventPassDesignSchema,
  normaliseEventPassDesign,
} from "~/lib/ticketing/pass-design";

import {
  ActivityType,
  GigStatus,
  Prisma,
  TicketEventStatus,
  TicketEventVisibility,
  TicketOrderStatus,
  TicketStatus,
} from "~Prisma/client";
import {
  adminProcedure,
  createTRPCRouter,
  assertCanViewEvent,
  eventOrganiserProcedure,
  eventViewerProcedure,
  publicProcedure,
  superadminProcedure,
} from "~/server/api/trpc";
import { patchOf, patchRows } from "~/server/api/patch-input";
import { logActivity } from "~/server/utils/activity-log";
import { recordUpdate } from "~/server/developer-api/updates";
import { eventPosterId } from "~/lib/ticketing/poster";
import {
  applyCostPlan,
  applyStaffPlan,
  applyTierPlan,
  costPlanSchema,
  staffPlanSchema,
  tierPlanSchema,
} from "~/server/ticketing/event-plan";
import { venueFeePerTicketCents } from "~/lib/ticketing/money";
import { onlineSalesCloseAt, previousTier } from "~/lib/ticketing/tiers";
import { isBot } from "~/server/ticketing/client";
import {
  allocationBudget,
  compCountForEvent,
  eventHeadcount,
  moveUnsoldToDoor,
  remainingInTier,
  tierUnavailableReason,
  withEventInventoryLock,
} from "~/server/ticketing/inventory";
import {
  getTicketingSettings,
  resolveBookingFee,
} from "~/server/ticketing/settings";
import {
  DiscountError,
  previewDiscountCode,
} from "~/server/ticketing/discounts";
import { enforceRateLimit } from "~/server/ticketing/rate-limit";
import { scheduleEventPassUpdates } from "~/server/wallet/apple-push";
import { eventHasPassVisibleChange } from "~/server/wallet/pass-updates";
import type { SerializedEditorState } from "lexical";
import { venueColumns } from "~/server/api/routers/venues";

/**
 * A tier shows "Only N left" on the buy panel at this many purchases or fewer.
 * Kept low so it reads as last call, not a running count.
 */
const LOW_STOCK_AT = 2;

/**
 * Admin CRUD for ticketed events, their tiers, and door staff assignments,
 * plus the public reads the buy panel needs.
 */

const LEXICAL_STATE_SCHEMA = z.custom<SerializedEditorState>(
  (val) =>
    typeof val === "object" &&
    val !== null &&
    "root" in (val as Record<string, unknown>),
  { message: "Invalid Lexical editor state" },
);

function toLexicalJsonInput(
  value: SerializedEditorState | null | undefined,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.JsonNull;
  return value as unknown as Prisma.InputJsonValue;
}

/** URL-safe slug, deduplicated with a numeric suffix. */
function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "event"
  );
}

async function uniqueSlug(
  db: Prisma.TransactionClient,
  desired: string,
  excludeId?: string,
): Promise<string> {
  const base = slugify(desired);
  for (let suffix = 0; suffix < 50; suffix++) {
    const candidate = suffix === 0 ? base : `${base}-${suffix + 1}`;
    const clash = await db.ticketEvent.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!clash || clash.id === excludeId) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** An event's tiers in the shape `tierPlanSchema` takes, by id, for an edit to fill in. */
async function storedTiers(tx: Prisma.TransactionClient, eventId: string) {
  const tiers = await tx.ticketTier.findMany({
    where: { eventId },
    select: {
      id: true,
      name: true,
      description: true,
      highlightDescription: true,
      priceCents: true,
      allocation: true,
      groupSize: true,
      releaseAfterPrevious: true,
      hideUntilReleased: true,
      salesChannel: true,
      salesStartAt: true,
      salesEndAt: true,
      isActive: true,
      isHidden: true,
      maxPerOrder: true,
      maxPerEmail: true,
      requiresApproval: true,
      accessLevel: true,
    },
  });
  return new Map(tiers.map((tier) => [tier.id, tier]));
}

const eventInputSchema = z.object({
  name: z.string().trim().min(1, "Give the event a name"),
  slug: z.string().trim().optional(),
  gigId: z.string().nullable().optional(),
  shortDescription: z.string().trim().max(300).nullable().optional(),
  descriptionLexical: LEXICAL_STATE_SCHEMA.nullable().optional(),
  posterFileUploadId: z.string().nullable().optional(),
  /** A saved venue. When given, its name and address win over the two below. */
  venueId: z.string().nullable().optional(),
  venueName: z.string().trim().nullable().optional(),
  venueAddress: z.string().trim().nullable().optional(),
  timezone: z.string().trim().default("Pacific/Auckland"),
  doorsAt: z.date().nullable().optional(),
  startsAt: z.date(),
  endsAt: z.date().nullable().optional(),
  salesOpenAt: z.date().nullable().optional(),
  salesCloseAt: z.date().nullable().optional(),
  capacity: z.number().int().min(1).nullable().optional(),
  /** A target for tickets given away. Never enforced — see `comps.ts`. */
  compAllowance: z.number().int().min(0).nullable().optional(),
  maxTicketsPerOrder: z.number().int().min(1).max(50).default(10),
  requireAttendeeNames: z.boolean().default(true),
  reentryAllowed: z.boolean().default(false),
  visibility: z
    .enum([
      TicketEventVisibility.PUBLIC,
      TicketEventVisibility.UNLISTED,
      TicketEventVisibility.PRIVATE,
    ])
    .default(TicketEventVisibility.PUBLIC),
  isR18: z.boolean().default(true),
  bookingFeeFixedCents: z.number().int().min(0).nullable().optional(),
  bookingFeePercentBp: z.number().int().min(0).max(5000).nullable().optional(),
  gstNumber: z.string().trim().nullable().optional(),
  venueHireCents: z.number().int().min(0).nullable().optional(),
  passVenueHire: z.boolean().optional(),

  // Wallet pass look, the event's own layer and its per-level overrides.
  // Validated here rather than trusted from the form, because the colours are
  // interpolated straight into the pass SVG.
  passDesign: eventPassDesignSchema
    .transform(normaliseEventPassDesign)
    .optional(),

  /**
   * The event's tiers and door staff as whole lists, in order. Present means
   * "make it so": rows missing from the list are removed. Absent leaves them
   * alone — see `~/server/ticketing/event-plan.ts`.
   */
  tiers: z.array(tierPlanSchema).optional(),
  staff: z.array(staffPlanSchema).optional(),
  costs: z.array(costPlanSchema).optional(),
});

/**
 * Whether this caller may see this event at all.
 *
 * Draft and archived are nobody's business either way. Beyond that, only
 * PRIVATE needs the key, and it is compared in constant time — the key is a
 * bearer credential, and there is no reason to leak how much of a guess was
 * right.
 */
export function isViewable(
  event: {
    status: TicketEventStatus;
    visibility: TicketEventVisibility;
    accessKey: string | null;
  },
  key: string | undefined,
): boolean {
  if (
    event.status === TicketEventStatus.DRAFT ||
    event.status === TicketEventStatus.ARCHIVED
  ) {
    return false;
  }
  if (event.visibility !== TicketEventVisibility.PRIVATE) return true;
  if (!event.accessKey || !key) return false;

  const expected = Buffer.from(event.accessKey);
  const given = Buffer.from(key);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** 32 bytes of base64url — unguessable, and short enough to paste. */
function newAccessKey(): string {
  return randomBytes(24).toString("base64url");
}

/** The link to hand out. Carries the key only when one is actually needed. */
function shareUrl(event: {
  slug: string;
  visibility: TicketEventVisibility;
  accessKey: string | null;
}): string {
  const base = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/events/${event.slug}`;
  return event.visibility === TicketEventVisibility.PRIVATE && event.accessKey
    ? `${base}?k=${encodeURIComponent(event.accessKey)}`
    : base;
}

function assertSaneDates(input: {
  startsAt: Date;
  endsAt?: Date | null;
  doorsAt?: Date | null;
  salesOpenAt?: Date | null;
  salesCloseAt?: Date | null;
}) {
  if (input.endsAt && input.endsAt < input.startsAt) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "The event can't end before it starts.",
    });
  }
  if (input.doorsAt && input.doorsAt > input.startsAt) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Doors can't open after the event starts.",
    });
  }
  if (
    input.salesOpenAt &&
    input.salesCloseAt &&
    input.salesCloseAt < input.salesOpenAt
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Ticket sales can't close before they open.",
    });
  }
}

/**
 * The warning for a cap that no longer covers the tiers under it, or null when
 * they fit — which is the usual case, and the case worth saying nothing about.
 */
async function describeOverAllocation(
  eventId: string,
  client: Prisma.TransactionClient,
): Promise<string | null> {
  const budget = await allocationBudget(eventId, client);
  if (budget.overAllocatedBy === 0) return null;

  const comped =
    budget.compsReserved > 0
      ? `, plus ${budget.compsReserved} kept for comps,`
      : "";
  return (
    `Tiers allocate ${budget.allocated}${comped} against a cap of ${budget.capacity}.` +
    ` Sales stop at the cap, so the last ${budget.overAllocatedBy} can't be sold —` +
    ` trim a tier to make the plan match the room.`
  );
}

export const ticketEventsRouter = createTRPCRouter({
  // ---------------------------------------------------------------- admin

  list: eventViewerProcedure
    .input(
      z
        .object({
          includeArchived: z.boolean().default(false),
        })
        .default({ includeArchived: false }),
    )
    .query(async ({ ctx, input }) => {
      const events = await ctx.db.ticketEvent.findMany({
        where: {
          ...(ctx.viewableEventIds ? { id: { in: ctx.viewableEventIds } } : {}),
          ...(input.includeArchived
            ? {}
            : { status: { not: TicketEventStatus.ARCHIVED } }),
        },
        orderBy: { startsAt: "desc" },
        include: {
          gig: { select: { id: true, title: true } },
          tiers: {
            select: {
              id: true,
              allocation: true,
              soldCount: true,
              heldCount: true,
              priceCents: true,
              groupSize: true,
            },
          },
          _count: { select: { tickets: true } },
          doorTotals: true,
        },
      });

      return events.map((event) => {
        const allocation = event.tiers.reduce((s, t) => s + t.allocation, 0);
        const sold =
          event.tiers.reduce((s, t) => s + t.soldCount, 0) +
          sumDoorTotals(event.doorTotals).tickets;
        return {
          ...event,
          totalAllocation: event.capacity ?? allocation,
          totalSold: sold,
          remaining: Math.max(0, (event.capacity ?? allocation) - sold),
        };
      });
    }),

  byId: eventViewerProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      assertCanViewEvent(ctx, input.id);
      const event = await ctx.db.ticketEvent.findUnique({
        where: { id: input.id },
        include: {
          gig: {
            select: {
              id: true,
              title: true,
              gigStartTime: true,
              posterFileUploadId: true,
            },
          },
          venue: {
            select: { id: true, name: true, address: true, logoFileId: true },
          },
          tiers: { orderBy: { sortOrder: "asc" } },
          staff: true,
          costs: { orderBy: { sortOrder: "asc" } },
          doorTotals: true,
          // Spend only: the Campaigns tab loads the rest itself.
          campaigns: { select: { spendCents: true } },
        },
      });
      if (!event) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
      }

      const [settings, staffUsers, revenue, budget, counts] = await Promise.all(
        [
          getTicketingSettings(),
          ctx.db.user.findMany({
            where: { id: { in: event.staff.map((s) => s.userId) } },
            select: { id: true, name: true, email: true, image: true },
          }),
          ctx.db.ticketOrder.aggregate({
            where: { eventId: event.id, status: TicketOrderStatus.PAID },
            _sum: { totalCents: true, refundedCents: true },
            _count: true,
          }),
          allocationBudget(event.id, ctx.db),
          // How much is behind each section of the admin page, so an empty list
          // is obvious before anyone opens it.
          Promise.all([
            ctx.db.ticketOrder.count({
              where: {
                eventId: event.id,
                status: {
                  in: [
                    TicketOrderStatus.PAID,
                    TicketOrderStatus.AWAITING_APPROVAL,
                    TicketOrderStatus.REFUNDED,
                    TicketOrderStatus.PARTIALLY_REFUNDED,
                  ],
                },
              },
            }),
            ctx.db.ticket.count({
              where: { eventId: event.id, status: TicketStatus.VALID },
            }),
            ctx.db.ticket.count({
              where: {
                eventId: event.id,
                isComp: true,
                hostTicketId: null,
                status: TicketStatus.VALID,
              },
            }),
            ctx.db.ticketLinkBatch.count({ where: { eventId: event.id } }),
          ]).then(([orders, tickets, comps, linkBatches]) => ({
            orders,
            tickets,
            comps,
            linkBatches,
          })),
        ],
      );

      const userById = new Map(staffUsers.map((u) => [u.id, u]));

      return {
        ...event,
        hasEnded: (event.endsAt ?? event.startsAt).getTime() <= Date.now(),
        shareUrl: shareUrl(event),
        effectiveBookingFee: resolveBookingFee(event, settings),
        siteDefaults: settings,
        // The door roster is the team's business, not a viewer's.
        staff: (ctx.viewableEventIds ? [] : event.staff).map((assignment) => ({
          ...assignment,
          user: userById.get(assignment.userId) ?? null,
        })),
        totals: {
          orders: revenue._count,
          grossCents: revenue._sum.totalCents ?? 0,
          refundedCents: revenue._sum.refundedCents ?? 0,
        },
        // What the tiers are allowed to hold between them, so the tier editor
        // shows the same arithmetic it will be judged by on save.
        budget,
        counts,
      };
    }),

  /**
   * Who outside the team can see this event's sales: each gets the read-only
   * organiser pages for this event and no other. Saved on their own, not with
   * the draft, since granting access is not something to leave half done.
   */
  viewers: adminProcedure
    .input(z.object({ eventId: z.string() }))
    .query(({ ctx, input }) =>
      ctx.db.ticketEventViewer.findMany({
        where: { eventId: input.eventId },
        orderBy: { createdAt: "asc" },
        select: {
          userId: true,
          createdAt: true,
          user: { select: { name: true, email: true } },
        },
      }),
    ),

  addViewer: adminProcedure
    .input(z.object({ eventId: z.string(), userId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.ticketEventViewer.upsert({
        where: { eventId_userId: input },
        update: {},
        create: { ...input, createdBy: ctx.session.user.id },
      });
    }),

  removeViewer: adminProcedure
    .input(z.object({ eventId: z.string(), userId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.ticketEventViewer.deleteMany({ where: input });
    }),

  /**
   * The event's share links: each opens the read-only organiser pages for
   * this event to whoever holds it, no account needed.
   */
  shareLinks: adminProcedure
    .input(z.object({ eventId: z.string() }))
    .query(({ ctx, input }) =>
      ctx.db.ticketEventShareLink.findMany({
        where: { eventId: input.eventId },
        orderBy: { createdAt: "asc" },
        select: { id: true, label: true, token: true, createdAt: true },
      }),
    ),

  createShareLink: adminProcedure
    .input(
      z.object({
        eventId: z.string(),
        label: z.string().trim().min(1).max(80),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db.ticketEventShareLink.create({
        data: {
          ...input,
          token: randomBytes(24).toString("base64url"),
          createdBy: ctx.session.user.id,
        },
      });
    }),

  /** Revokes the link: it stops working at once. */
  deleteShareLink: adminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.ticketEventShareLink.deleteMany({ where: { id: input.id } });
    }),

  /**
   * What each tier has sold and is holding right now, plus comps issued. Small
   * enough for the tier editor to poll while somebody is judging the cap, and
   * separate from `byId` so polling it never disturbs the draft.
   */
  liveCounts: eventOrganiserProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const [event, tiers, comps] = await Promise.all([
        ctx.db.ticketEvent.findUniqueOrThrow({
          where: { id: input.id },
          select: { salesCloseAt: true, doorsAt: true, startsAt: true },
        }),
        ctx.db.ticketTier.findMany({
          where: { eventId: input.id },
          select: {
            id: true,
            sortOrder: true,
            salesChannel: true,
            isActive: true,
            allocation: true,
            soldCount: true,
            heldCount: true,
          },
        }),
        compCountForEvent(ctx.db, input.id),
      ]);
      return {
        tiers: moveUnsoldToDoor(
          tiers,
          onlineSalesCloseAt(event),
          new Date(),
        ).map(({ id, soldCount, heldCount, moved }) => ({
          id,
          soldCount,
          heldCount,
          moved,
        })),
        comps,
      };
    }),

  create: adminProcedure
    .input(eventInputSchema)
    .mutation(async ({ ctx, input }) => {
      assertSaneDates(input);

      const settings = await getTicketingSettings();
      const slug = await uniqueSlug(ctx.db, input.slug ?? input.name);

      const event = await ctx.db.$transaction(async (tx) => {
        const created = await tx.ticketEvent.create({
          data: {
            slug,
            name: input.name,
            gigId: input.gigId ?? null,
            shortDescription: input.shortDescription ?? null,
            descriptionLexical: toLexicalJsonInput(input.descriptionLexical),
            posterFileUploadId: input.posterFileUploadId ?? null,
            venueName: input.venueName ?? null,
            venueAddress: input.venueAddress ?? null,
            ...(input.venueId ? await venueColumns(tx, input.venueId) : {}),
            timezone: input.timezone,
            doorsAt: input.doorsAt ?? null,
            startsAt: input.startsAt,
            endsAt: input.endsAt ?? null,
            salesOpenAt: input.salesOpenAt ?? null,
            salesCloseAt: input.salesCloseAt ?? null,
            capacity: input.capacity ?? null,
            compAllowance: input.compAllowance ?? null,
            maxTicketsPerOrder: input.maxTicketsPerOrder,
            requireAttendeeNames: input.requireAttendeeNames,
            reentryAllowed: input.reentryAllowed,
            visibility: input.visibility,
            // Minted up front so the share link exists the moment an event is
            // made private, rather than on some later save.
            accessKey:
              input.visibility === TicketEventVisibility.PRIVATE
                ? newAccessKey()
                : null,
            isR18: input.isR18,
            bookingFeeFixedCents: input.bookingFeeFixedCents ?? null,
            bookingFeePercentBp: input.bookingFeePercentBp ?? null,
            venueHireCents: input.venueHireCents ?? null,
            passVenueHire: input.passVenueHire ?? false,
            // Snapshot the GST number so a receipt reprinted in two years still
            // shows the number that was current at the time of sale.
            gstNumber: input.gstNumber ?? settings.gstNumber,
            // Unset fields stay unset rather than pinned to house style, so a
            // level's own design can still show through.
            ...(input.passDesign !== undefined
              ? { passDesign: input.passDesign }
              : {}),
          },
        });
        // Nothing can be selling yet, so no inventory lock is needed: the
        // plan is judged against an empty room.
        if (input.tiers) await applyTierPlan(tx, created.id, input.tiers);
        if (input.staff) {
          await applyStaffPlan(
            tx,
            created.id,
            input.staff,
            ctx.session.user.id,
          );
        }
        if (input.costs) await applyCostPlan(tx, created.id, input.costs);
        return created;
      });

      await logActivity({
        type: ActivityType.TICKET_EVENT_CREATED,
        action: `Created ticketed event "${event.name}"`,
        userId: ctx.session.user.id,
        details: { eventId: event.id, slug: event.slug },
      });

      return event;
    }),

  /**
   * Change some of an event; fields left out stay as they are. `tiers`,
   * `staff` and `costs` are whole lists when given, so rows missing from them
   * are removed, but a tier naming a saved tier's id only has to carry what
   * changes about it.
   */
  update: adminProcedure
    .input(
      patchOf(eventInputSchema).extend({
        id: z.string(),
        tiers: z
          .array(patchOf(tierPlanSchema))
          .optional()
          .describe(
            "Every tier the event should have, in order. Tiers left out are deleted. A tier with a saved id needs only the fields that change; a new tier needs name, priceCents and allocation.",
          ),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, tiers, staff, costs, ...rest } = input;

      const existing = await ctx.db.ticketEvent.findUnique({ where: { id } });
      if (!existing) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
      }

      // Under the event's inventory lock: the cap and the tier plan are read
      // and written against the same rows a checkout would be holding.
      const {
        saved: event,
        slug,
        capacityWarning,
      } = await withEventInventoryLock(id, async (tx) => {
        assertSaneDates({
          startsAt: rest.startsAt ?? existing.startsAt,
          endsAt: rest.endsAt === undefined ? existing.endsAt : rest.endsAt,
          doorsAt: rest.doorsAt === undefined ? existing.doorsAt : rest.doorsAt,
          salesOpenAt:
            rest.salesOpenAt === undefined
              ? existing.salesOpenAt
              : rest.salesOpenAt,
          salesCloseAt:
            rest.salesCloseAt === undefined
              ? existing.salesCloseAt
              : rest.salesCloseAt,
        });

        // The cap is a statement about the room, so it is measured against
        // everyone already committed to it — sold, mid-checkout, and comped —
        // rather than against sales alone.
        if (rest.capacity != null) {
          const { headcount } = await eventHeadcount(tx, id);
          if (rest.capacity < headcount) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: `${headcount} tickets are already sold, held or comped — the cap can't go below that.`,
            });
          }
        }

        const slug =
          rest.slug && rest.slug !== existing.slug
            ? await uniqueSlug(tx, rest.slug, id)
            : undefined;

        const saved = await tx.ticketEvent.update({
          where: { id },
          data: {
            ...(slug ? { slug } : {}),
            ...(rest.name !== undefined ? { name: rest.name } : {}),
            ...(rest.gigId !== undefined ? { gigId: rest.gigId } : {}),
            ...(rest.shortDescription !== undefined
              ? { shortDescription: rest.shortDescription }
              : {}),
            ...(rest.descriptionLexical !== undefined
              ? {
                  descriptionLexical: toLexicalJsonInput(
                    rest.descriptionLexical,
                  ),
                }
              : {}),
            ...(rest.posterFileUploadId !== undefined
              ? { posterFileUploadId: rest.posterFileUploadId }
              : {}),
            ...(rest.venueName !== undefined
              ? { venueName: rest.venueName }
              : {}),
            ...(rest.venueAddress !== undefined
              ? { venueAddress: rest.venueAddress }
              : {}),
            ...(rest.venueId === null ? { venueId: null } : {}),
            ...(rest.venueId ? await venueColumns(tx, rest.venueId) : {}),
            ...(rest.timezone !== undefined ? { timezone: rest.timezone } : {}),
            ...(rest.doorsAt !== undefined ? { doorsAt: rest.doorsAt } : {}),
            ...(rest.startsAt !== undefined ? { startsAt: rest.startsAt } : {}),
            ...(rest.endsAt !== undefined ? { endsAt: rest.endsAt } : {}),
            ...(rest.salesOpenAt !== undefined
              ? { salesOpenAt: rest.salesOpenAt }
              : {}),
            ...(rest.salesCloseAt !== undefined
              ? { salesCloseAt: rest.salesCloseAt }
              : {}),
            ...(rest.capacity !== undefined ? { capacity: rest.capacity } : {}),
            ...(rest.compAllowance !== undefined
              ? { compAllowance: rest.compAllowance }
              : {}),
            ...(rest.maxTicketsPerOrder !== undefined
              ? { maxTicketsPerOrder: rest.maxTicketsPerOrder }
              : {}),
            ...(rest.requireAttendeeNames !== undefined
              ? { requireAttendeeNames: rest.requireAttendeeNames }
              : {}),
            ...(rest.visibility !== undefined
              ? {
                  visibility: rest.visibility,
                  // Turning privacy on needs a key; turning it off keeps the old
                  // one, so flipping back doesn't silently resurrect dead links.
                  ...(rest.visibility === TicketEventVisibility.PRIVATE &&
                  !existing.accessKey
                    ? { accessKey: newAccessKey() }
                    : {}),
                }
              : {}),
            ...(rest.reentryAllowed !== undefined
              ? { reentryAllowed: rest.reentryAllowed }
              : {}),
            ...(rest.isR18 !== undefined ? { isR18: rest.isR18 } : {}),
            ...(rest.bookingFeeFixedCents !== undefined
              ? { bookingFeeFixedCents: rest.bookingFeeFixedCents }
              : {}),
            ...(rest.bookingFeePercentBp !== undefined
              ? { bookingFeePercentBp: rest.bookingFeePercentBp }
              : {}),
            ...(rest.gstNumber !== undefined
              ? { gstNumber: rest.gstNumber }
              : {}),
            ...(rest.venueHireCents !== undefined
              ? { venueHireCents: rest.venueHireCents }
              : {}),
            ...(rest.passVenueHire !== undefined
              ? { passVenueHire: rest.passVenueHire }
              : {}),
            ...(rest.passDesign !== undefined
              ? { passDesign: rest.passDesign }
              : {}),
          },
        });

        // The tier plan is judged against the cap just saved, and both go
        // through together: a cap and the tiers that fit it can't half-land.
        if (tiers) {
          await applyTierPlan(
            tx,
            id,
            patchRows(
              z.array(tierPlanSchema),
              await storedTiers(tx, id),
              tiers,
            ),
          );
        }
        if (staff) await applyStaffPlan(tx, id, staff, ctx.session.user.id);
        if (costs) await applyCostPlan(tx, id, costs);

        // In plan order, so the editor can learn the ids of rows it just
        // created without waiting for a refetch.
        const savedTiers = await tx.ticketTier.findMany({
          where: { eventId: id },
          orderBy: { sortOrder: "asc" },
          select: { id: true },
        });

        // Lowering the cap under what the tiers already hold is allowed — the
        // alternative is an admin who can't get the number down without first
        // unpicking every tier — but it is never silent. Checkout enforces the
        // cap, so from here the tiers can't all sell out.
        const capacityWarning =
          rest.capacity === undefined &&
          rest.compAllowance === undefined &&
          !tiers
            ? null
            : await describeOverAllocation(id, tx);

        return {
          saved: { ...saved, tiers: savedTiers },
          slug,
          capacityWarning,
        };
      });

      await logActivity({
        type: ActivityType.TICKET_EVENT_UPDATED,
        action: `Updated ticketed event "${event.name}"`,
        userId: ctx.session.user.id,
        details: { eventId: event.id },
      });
      await recordUpdate({ type: "event.updated", eventId: event.id });

      // Anything printed on a wallet pass changed, so push the new version to
      // the phones already holding one. Failures are logged, never fatal — a
      // pass that missed an update is not a reason to fail the edit.
      if (
        eventHasPassVisibleChange(existing, {
          ...rest,
          ...(slug ? { slug } : {}),
        })
      ) {
        scheduleEventPassUpdates(event.id);
      }

      return { ...event, capacityWarning };
    }),

  setStatus: adminProcedure
    .input(
      z.object({
        id: z.string(),
        status: z.enum([
          TicketEventStatus.DRAFT,
          TicketEventStatus.PUBLISHED,
          TicketEventStatus.SALES_PAUSED,
          TicketEventStatus.SOLD_OUT,
          TicketEventStatus.CANCELLED,
          TicketEventStatus.ARCHIVED,
        ]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.db.ticketEvent.findUnique({
        where: { id: input.id },
        include: { tiers: { select: { id: true } } },
      });
      if (!existing) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
      }

      if (
        input.status === TicketEventStatus.PUBLISHED &&
        existing.tiers.length === 0
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Add at least one ticket tier before publishing.",
        });
      }

      const event = await ctx.db.ticketEvent.update({
        where: { id: input.id },
        data: {
          status: input.status,
          ...(input.status === TicketEventStatus.PUBLISHED &&
          !existing.publishedAt
            ? { publishedAt: new Date() }
            : {}),
        },
      });

      await logActivity({
        type:
          input.status === TicketEventStatus.PUBLISHED
            ? ActivityType.TICKET_EVENT_PUBLISHED
            : input.status === TicketEventStatus.CANCELLED
              ? ActivityType.TICKET_EVENT_CANCELLED
              : ActivityType.TICKET_EVENT_UPDATED,
        action: `Set "${event.name}" to ${input.status}`,
        userId: ctx.session.user.id,
        details: { eventId: event.id, status: input.status },
      });

      if (input.status === TicketEventStatus.CANCELLED) {
        scheduleEventPassUpdates(event.id);
      }

      return event;
    }),

  delete: adminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const ticketCount = await ctx.db.ticket.count({
        where: { eventId: input.id },
      });
      if (ticketCount > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Tickets have been issued for this event — archive it instead of deleting.",
        });
      }

      const event = await ctx.db.ticketEvent.delete({
        where: { id: input.id },
      });

      await logActivity({
        type: ActivityType.TICKET_EVENT_DELETED,
        action: `Deleted ticketed event "${event.name}"`,
        userId: ctx.session.user.id,
        details: { eventId: event.id },
      });

      return { ok: true as const };
    }),

  /**
   * Wipe the door back to before anyone arrived: every scan and ID check for
   * the event is deleted, so nobody is admitted, departed or denied and every
   * ticket scans fresh. Tickets themselves are untouched — void and refunded
   * stay that way. For clearing out a test run of the door.
   *
   * Superadmins only, because it deletes the scan log the rest of the system
   * treats as append-only.
   */
  resetEntry: superadminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const event = await ctx.db.ticketEvent.findUnique({
        where: { id: input.id },
        select: { id: true, name: true },
      });
      if (!event) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
      }

      const [scans, idChecks] = await ctx.db.$transaction([
        ctx.db.ticketScan.deleteMany({ where: { eventId: event.id } }),
        ctx.db.idCheck.deleteMany({ where: { eventId: event.id } }),
      ]);

      await logActivity({
        type: ActivityType.TICKET_EVENT_UPDATED,
        action: `Reset entry for "${event.name}"`,
        userId: ctx.session.user.id,
        details: {
          eventId: event.id,
          scansDeleted: scans.count,
          idChecksDeleted: idChecks.count,
        },
      });

      return { ok: true as const, scans: scans.count };
    }),

  /**
   * A fresh draft copied from an existing event, for the night that runs again.
   *
   * Settings, tiers and costs come across; everything that belongs to the
   * original night does not — its gig link, sales, orders, staff and share
   * key. Dates are copied as they are, so the admin moves them before
   * publishing.
   */
  duplicate: adminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const source = await ctx.db.ticketEvent.findUnique({
        where: { id: input.id },
        include: {
          tiers: { orderBy: { sortOrder: "asc" } },
          costs: { orderBy: { sortOrder: "asc" } },
        },
      });
      if (!source) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
      }

      const name = `${source.name} (copy)`;
      const event = await ctx.db.ticketEvent.create({
        data: {
          slug: await uniqueSlug(ctx.db, name),
          name,
          shortDescription: source.shortDescription,
          descriptionLexical: source.descriptionLexical ?? Prisma.JsonNull,
          posterFileUploadId: source.posterFileUploadId,
          venueId: source.venueId,
          venueName: source.venueName,
          venueAddress: source.venueAddress,
          timezone: source.timezone,
          doorsAt: source.doorsAt,
          startsAt: source.startsAt,
          endsAt: source.endsAt,
          salesOpenAt: source.salesOpenAt,
          salesCloseAt: source.salesCloseAt,
          visibility: source.visibility,
          accessKey:
            source.visibility === TicketEventVisibility.PRIVATE
              ? newAccessKey()
              : null,
          capacity: source.capacity,
          compAllowance: source.compAllowance,
          maxTicketsPerOrder: source.maxTicketsPerOrder,
          requireAttendeeNames: source.requireAttendeeNames,
          reentryAllowed: source.reentryAllowed,
          isR18: source.isR18,
          bookingFeeFixedCents: source.bookingFeeFixedCents,
          bookingFeePercentBp: source.bookingFeePercentBp,
          gstRateBp: source.gstRateBp,
          gstNumber: source.gstNumber,
          venueHireCents: source.venueHireCents,
          passVenueHire: source.passVenueHire,
          costs: {
            create: source.costs.map(({ label, amountCents, sortOrder }) => ({
              label,
              amountCents,
              sortOrder,
            })),
          },
          passDesign: source.passDesign ?? Prisma.DbNull,
          tiers: {
            create: source.tiers.map((tier) => ({
              name: tier.name,
              description: tier.description,
              highlightDescription: tier.highlightDescription,
              priceCents: tier.priceCents,
              allocation: tier.allocation,
              groupSize: tier.groupSize,
              releaseAfterPrevious: tier.releaseAfterPrevious,
              hideUntilReleased: tier.hideUntilReleased,
              salesChannel: tier.salesChannel,
              salesStartAt: tier.salesStartAt,
              salesEndAt: tier.salesEndAt,
              isActive: tier.isActive,
              isHidden: tier.isHidden,
              maxPerOrder: tier.maxPerOrder,
              maxPerEmail: tier.maxPerEmail,
              requiresApproval: tier.requiresApproval,
              accessLevel: tier.accessLevel,
              sortOrder: tier.sortOrder,
            })),
          },
        },
        select: { id: true, name: true, slug: true },
      });

      await logActivity({
        type: ActivityType.TICKET_EVENT_CREATED,
        action: `Duplicated "${source.name}" as "${event.name}"`,
        userId: ctx.session.user.id,
        details: {
          eventId: event.id,
          slug: event.slug,
          fromEventId: source.id,
        },
      });

      return event;
    }),

  /**
   * Mint a new access key, killing every link already sent.
   *
   * The reason this exists: a private event's link is a bearer credential, and
   * the way it leaks is somebody forwarding it. Rotating is how you take it
   * back — everyone still invited needs the new link.
   */
  rotateAccessKey: adminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const event = await ctx.db.ticketEvent.update({
        where: { id: input.id },
        data: { accessKey: newAccessKey() },
        select: { id: true, slug: true, visibility: true, accessKey: true },
      });

      await logActivity({
        type: ActivityType.TICKET_EVENT_UPDATED,
        action: "Rotated the private event link",
        userId: ctx.session.user.id,
        details: { eventId: event.id },
      });

      return { shareUrl: shareUrl(event) };
    }),

  // ---------------------------------------------------------------- public

  /**
   * A checkpoint on a visit to an event's page, sent by the page itself:
   * `view` when it loads, `basket` the first time a ticket goes in. The top
   * of the checkout journey; the tags are the visit's, the same ones a
   * checkout from this tab will carry. A visit counts once per event, so a
   * refresh adds nothing, a basket before a view still makes the row, and
   * crawlers and link previews are ignored. Never fails: a stats row is not
   * worth an error on the page.
   */
  recordVisit: publicProcedure
    .input(
      z.object({
        eventId: z.string(),
        visitId: z.string().min(8).max(64),
        checkpoint: z.enum(["view", "basket"]),
        utm: z
          .object({
            source: z.string().max(120).optional(),
            medium: z.string().max(120).optional(),
            campaign: z.string().max(120).optional(),
            content: z.string().max(120).optional(),
          })
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (isBot(ctx.headers)) return;
      // One statement that does nothing for an unknown event, and on a
      // repeat only fills in a basket time that isn't there yet. The clock
      // is the database's, the same one `createdAt` defaults to.
      await ctx.db.$executeRaw`
        INSERT INTO "ticket_event_view"
          ("id", "eventId", "visitId", "firstAddedAt", "utmSource", "utmMedium", "utmCampaign", "utmContent")
        SELECT
          ${randomUUID()}::text,
          e.id,
          ${input.visitId}::text,
          CASE WHEN ${input.checkpoint}::text = 'basket' THEN now() END,
          ${input.utm?.source ?? null}::text,
          ${input.utm?.medium ?? null}::text,
          ${input.utm?.campaign ?? null}::text,
          ${input.utm?.content ?? null}::text
        FROM "ticket_event" e
        WHERE e.id = ${input.eventId}
        ON CONFLICT ("eventId", "visitId") DO UPDATE
          SET "firstAddedAt" = COALESCE("ticket_event_view"."firstAddedAt", EXCLUDED."firstAddedAt")
      `.catch(() => undefined);
    }),

  /**
   * The public event page.
   *
   * Returns null rather than throwing for anything the caller isn't allowed to
   * see, so a private event is indistinguishable from one that doesn't exist —
   * a 403 would confirm that something is on at that address.
   */
  bySlug: publicProcedure
    .input(
      z.object({
        slug: z.string(),
        /** The `?k=` off a private event's share link. */
        key: z.string().max(120).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const event = await ctx.db.ticketEvent.findUnique({
        where: { slug: input.slug },
        include: {
          tiers: { orderBy: { sortOrder: "asc" } },
          venue: { select: { logoFileId: true } },
          gig: {
            select: {
              id: true,
              slug: true,
              title: true,
              status: true,
              isTba: true,
              posterFileUploadId: true,
            },
          },
        },
      });

      if (!event || !isViewable(event, input.key)) return null;

      return toPublicEvent(
        {
          ...event,
          descriptionLexical: await resolveLinkTags(
            ctx.db,
            event.descriptionLexical,
          ),
        },
        await getTicketingSettings(),
      );
    }),

  /**
   * The buy panel's code box. Checks a code before anything is in the basket
   * and returns the hidden tiers it opens, in the same shape as the event's
   * own tiers so the panel can list them alongside. What it is worth is still
   * priced by `quote`, against the basket.
   */
  checkCode: publicProcedure
    .input(
      z.object({
        eventId: z.string(),
        code: z.string().trim().min(1).max(64),
      }),
    )
    .query(async ({ ctx, input }) => {
      // Shares its budget with `quote`, so the two together can't be used to
      // guess codes faster than either alone.
      const ip =
        ctx.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
      await enforceRateLimit({
        key: `discount:${ip}`,
        limit: 20,
        windowSeconds: 300,
        message: "Too many code attempts. Wait a few minutes and try again.",
      });

      const event = await ctx.db.ticketEvent.findUnique({
        where: { id: input.eventId },
        include: { tiers: { orderBy: { sortOrder: "asc" } } },
      });
      if (!event) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
      }

      try {
        const preview = await previewDiscountCode(ctx.db, {
          code: input.code,
          eventId: event.id,
        });
        const unlocked = new Set(preview.unlockedTierIds);
        const settings = await getTicketingSettings();
        return {
          ok: true as const,
          code: preview.code,
          tiers: toPublicEvent(event, settings, unlocked).tiers.filter((tier) =>
            unlocked.has(tier.id),
          ),
        };
      } catch (cause) {
        if (cause instanceof DiscountError) {
          return { ok: false as const, message: cause.message };
        }
        throw cause;
      }
    }),

  /** Buy panel data for a gig page. Null when the gig has no live event. */
  forGig: publicProcedure
    .input(z.object({ gigId: z.string() }))
    .query(async ({ ctx, input }) => {
      const event = await ctx.db.ticketEvent.findFirst({
        where: {
          gigId: input.gigId,
          // A TBA gig's page withholds its tickets, and an event would tell
          // anybody holding the gig's id its name and date.
          gig: { isTba: false },
          // A gig page is a public listing; an unlisted or private event must
          // not be discoverable through one.
          visibility: TicketEventVisibility.PUBLIC,
          status: {
            in: [
              TicketEventStatus.PUBLISHED,
              TicketEventStatus.SALES_PAUSED,
              TicketEventStatus.SOLD_OUT,
              TicketEventStatus.CANCELLED,
            ],
          },
        },
        orderBy: { startsAt: "asc" },
        include: {
          tiers: { orderBy: { sortOrder: "asc" } },
          gig: {
            select: {
              id: true,
              slug: true,
              title: true,
              status: true,
              isTba: true,
              posterFileUploadId: true,
            },
          },
        },
      });

      if (!event) return null;
      return toPublicEvent(event, await getTicketingSettings());
    }),

  /** Upcoming on-sale events, for `/events`. */
  upcoming: publicProcedure.query(async ({ ctx }) => {
    const events = await ctx.db.ticketEvent.findMany({
      where: {
        status: {
          in: [
            TicketEventStatus.PUBLISHED,
            TicketEventStatus.SALES_PAUSED,
            TicketEventStatus.SOLD_OUT,
          ],
        },
        visibility: TicketEventVisibility.PUBLIC,
        startsAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) },
      },
      orderBy: { startsAt: "asc" },
      include: {
        tiers: { orderBy: { sortOrder: "asc" } },
        // The gigs list matches events to gigs by this; `toPublicEvent` still
        // drops it unless the gig is published.
        gig: {
          select: {
            id: true,
            slug: true,
            title: true,
            status: true,
            isTba: true,
            posterFileUploadId: true,
          },
        },
      },
    });

    const settings = await getTicketingSettings();
    return events.map((event) => toPublicEvent(event, settings));
  }),
});

type EventWithTiers = Prisma.TicketEventGetPayload<{
  include: { tiers: true };
}> & {
  gig?: {
    id: string;
    slug: string | null;
    title: string;
    status: GigStatus;
    isTba: boolean;
    posterFileUploadId: string | null;
  } | null;
  /** Only the event page loads it, for the logo beside "Where". */
  venue?: { logoFileId: string | null } | null;
};

/**
 * Public projection of an event.
 *
 * Deliberately does not leak `soldCount` — a promoter's sales numbers are not
 * public information. Remaining stock shows only as a count at `LOW_STOCK_AT`
 * or fewer, and through `maxPerOrder`, which is capped at what's left once
 * that drops below the tier's own limit.
 */
function toPublicEvent(
  event: EventWithTiers,
  settings: Awaited<ReturnType<typeof getTicketingSettings>>,
  /** Hidden tiers a buyer's code has opened, listed like any other. */
  unlockedTierIds: ReadonlySet<string> = new Set(),
) {
  const now = new Date();
  const fee = resolveBookingFee(event, settings);
  // Checkout refuses past this, so the page stops offering tickets too.
  const closeAt = onlineSalesCloseAt(event);
  const salesClosed = now > closeAt;

  // A tier waiting for the one before it is listed locked, so buyers can see
  // the price going up, unless it's set to stay hidden until it opens.
  const tiers = event.tiers
    .map((tier) => ({
      tier,
      reason:
        tierUnavailableReason(tier, now, {
          tiers: event.tiers,
          unlockedHiddenTiers: [...unlockedTierIds],
        }) ?? (salesClosed ? ("SALES_CLOSED" as const) : null),
    }))
    .filter(
      ({ tier, reason }) =>
        (!tier.isHidden || unlockedTierIds.has(tier.id)) &&
        !(reason === "WAITING_FOR_PREVIOUS" && tier.hideUntilReleased) &&
        reason !== "NOT_SOLD_HERE",
    )
    .map(({ tier, reason }) => {
      // In purchases, which is what the buyer is counting: "2 left" of a group
      // tier is two groups.
      const remaining = Math.floor(remainingInTier(tier) / tier.groupSize);
      const above =
        reason === "WAITING_FOR_PREVIOUS"
          ? previousTier(event.tiers, tier)
          : null;
      const aboveLeft = above
        ? Math.floor(remainingInTier(above) / above.groupSize)
        : 0;
      return {
        id: tier.id,
        name: tier.name,
        description: tier.description,
        highlightDescription: tier.highlightDescription,
        priceCents: tier.priceCents,
        groupSize: tier.groupSize,
        // Never more than are left, so the stepper stops at "Only 2 left".
        maxPerOrder: Math.min(tier.maxPerOrder, remaining),
        isFree: tier.priceCents === 0,
        requiresApproval: tier.requiresApproval,
        accessLevel: tier.accessLevel,
        available: reason === null,
        unavailableReason: reason,
        salesStartAt: tier.salesStartAt,
        salesEndAt: tier.salesEndAt,
        lowStock: remaining > 0 && remaining <= LOW_STOCK_AT,
        remainingIfLow:
          remaining > 0 && remaining <= LOW_STOCK_AT ? remaining : null,
        /**
         * The tier this one opens after. `left` is how many of it are left,
         * published only when one order could take them all, which is what
         * lets the buy panel open this tier for a basket that does.
         */
        waitingFor: above
          ? {
              tierId: above.id,
              name: above.name,
              left: aboveLeft <= above.maxPerOrder ? aboveLeft : null,
            }
          : null,
      };
    });

  const onSale = tiers.some((tier) => tier.available);
  // Door-only space still to sell, so a page with nothing left online can say
  // there will be tickets on the night rather than that there are none.
  const doorSales = moveUnsoldToDoor(event.tiers, closeAt, now).some(
    (tier) =>
      tier.salesChannel === "DOOR" &&
      tier.isActive &&
      remainingInTier(tier) >= tier.groupSize,
  );
  const cheapest = tiers
    .filter((tier) => tier.available)
    .reduce<number | null>(
      (min, tier) =>
        min === null ? tier.priceCents : Math.min(min, tier.priceCents),
      null,
    );

  return {
    id: event.id,
    slug: event.slug,
    name: event.name,
    status: event.status,
    visibility: event.visibility,
    shortDescription: event.shortDescription,
    descriptionLexical: event.descriptionLexical,
    posterFileUploadId: eventPosterId(event),
    venueName: event.venueName,
    venueAddress: event.venueAddress,
    venueLogoFileId: event.venue?.logoFileId ?? null,
    timezone: event.timezone,
    doorsAt: event.doorsAt,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    isR18: event.isR18,
    maxTicketsPerOrder: event.maxTicketsPerOrder,
    requireAttendeeNames: event.requireAttendeeNames,
    // The event has its own name and its own status, so it can be on sale while
    // the gig it belongs to is still a draft. Linking to that gig would name it
    // and lead to a page only an admin can open. A TBA gig is not linked either:
    // the link carries its real title.
    gig:
      event.gig?.status === GigStatus.PUBLISHED && !event.gig.isTba
        ? { id: event.gig.id, slug: event.gig.slug, title: event.gig.title }
        : null,
    tiers,
    onSale,
    doorSales,
    fromPriceCents: cheapest,
    /** Disclosed up front — NZ drip-pricing rules mean fees can't be a surprise. */
    bookingFee: fee,
    /** Venue hire passed on, per ticket. Zero when the event keeps it. */
    venueFeePerTicketCents: venueFeePerTicketCents(event),
    salesOpenAt: event.salesOpenAt,
    salesCloseAt: closeAt,
  };
}

export type PublicTicketEvent = NonNullable<
  Awaited<ReturnType<typeof toPublicEvent>>
>;
