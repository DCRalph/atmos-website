import { getTbaText } from "~/lib/gig-flags";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  createTRPCRouter,
  publicProcedure,
  adminProcedure,
} from "~/server/api/trpc";
import { patchOf, patchRows } from "~/server/api/patch-input";
import {
  getTodayRangeStart,
  getTodayRangeEnd,
  isGigHappeningNow,
} from "~/lib/date-utils";
import { softDeleteFile } from "~/server/uploads/files";
import { logUserActivity } from "~/server/utils/activity-log";
import {
  ActivityType,
  FileUploadStatus,
  GigScheduleKind,
  GigStatus,
  type GigMedia,
} from "~Prisma/client";
import { toPublicLineUp, type LineUpSource } from "~/lib/run-sheet/line-up";
import { AFFILIATED_LEAD_MS } from "~/lib/gig-visibility";
import {
  donationAmountsSchema,
  donationRecommendedSchema,
} from "~/lib/donations";
import { resolveGigId } from "~/server/gig-lookup";
import { claimGigSlug } from "~/server/gig-slug";
import { resolveLinkTags } from "~/server/link-tags";
import { teaserPosterUrl } from "~/server/gig-teaser";
import { userHasPermission } from "~/server/utils/permissions";
import { photoCreditSchema } from "~/lib/photo-credit";
import type { SerializedEditorState } from "lexical";
import { Prisma } from "~Prisma/client";

/**
 * A serialized Lexical editor state. We only check that the value is an
 * object with a `root` key at the boundary; Lexical itself enforces the full
 * schema when it parses the content back into the editor.
 */
const LEXICAL_STATE_SCHEMA = z.custom<SerializedEditorState>(
  (val) =>
    typeof val === "object" &&
    val !== null &&
    "root" in (val as Record<string, unknown>),
  { message: "Invalid Lexical editor state" },
);

/**
 * Convert a user-supplied Lexical state (or explicit null) into a value
 * Prisma accepts for a nullable `Json` column. `undefined` means "leave
 * untouched" and is passed through.
 */
function toLexicalJsonInput(
  value: SerializedEditorState | null | undefined,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.JsonNull;
  return value as unknown as Prisma.InputJsonValue;
}

/**
 * A gig's run sheet as the admin editor sends it: every row that should exist,
 * in display order. Absent rows are removals, which is why `id` matters — a row
 * that comes back with its id keeps the notifications it has already sent, and a
 * row that comes back without one is new.
 *
 * The line-up is not a separate thing. A `SET` row is a line-up entry; the
 * public bill is built from these and nothing else.
 */
const SCHEDULE_ROW = z.object({
  /** Absent on a row that has never been saved. */
  id: z.string().min(1).optional(),
  kind: z.enum(GigScheduleKind),
  /** Who is playing this slot, in billing order. A back to back is two or more. */
  artistProfileIds: z.array(z.string().min(1)).max(6).default([]),
  label: z.string().max(120).nullish(),
  role: z.string().max(80).nullish(),
  startsAt: z.coerce.date().nullish(),
  endsAt: z.coerce.date().nullish(),
  notes: z.string().max(4000).nullish(),
  /** Minutes before the cue to warn. Capped so a typo cannot warn a week out. */
  leadMinutes: z.array(z.number().int().min(1).max(720)).max(4).default([]),
  /** Narrows the gig's recipients for this cue. Empty means "the gig's list". */
  recipientUserIds: z.array(z.string().min(1)).default([]),
});

const SCHEDULE_ITEM_INPUT = z.array(SCHEDULE_ROW).superRefine((rows, ctx) => {
  rows.forEach((row, index) => {
    const artists = uniqueStrings(row.artistProfileIds);
    if (row.kind === GigScheduleKind.SET && artists.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "A set needs somebody playing it",
        path: [index, "artistProfileIds"],
      });
    }
    if (row.kind !== GigScheduleKind.SET && artists.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: "Only a set carries artists",
        path: [index, "artistProfileIds"],
      });
    }
    if (row.startsAt && row.endsAt && row.endsAt < row.startsAt) {
      ctx.addIssue({
        code: "custom",
        message: "A row cannot end before it starts",
        path: [index, "endsAt"],
      });
    }
  });
});

type ScheduleItemInput = z.infer<typeof SCHEDULE_ITEM_INPUT>;

/** The URL slug. Empty makes it from the title; absent leaves it as stored. */
const SLUG_INPUT = z.string().optional();

/** Everything the gig editor owns. `saveAll` takes all of it, `update` any of it. */
const GIG_EDITOR_FIELDS = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1),
  slug: SLUG_INPUT,
  shortDescription: z.string().nullish(),
  descriptionLexical: LEXICAL_STATE_SCHEMA.optional().nullable(),
  isTba: z.boolean(),
  tbaText: z.string().trim().max(120).nullish(),
  /** Only kept on a TBA gig. */
  announceAt: z.date().nullish(),
  isAffiliated: z.boolean(),
  /** A saved venue, shown on the gig page with its logo. */
  venueId: z.string().nullish(),
  ticketLink: z.string().nullish(),
  gigStartTime: z.date(),
  gigEndTime: z.date().nullish(),
  /** Gallery settings save immediately and are left as stored when omitted. */
  showGalleryBeforeGig: z.boolean().optional(),
  /** Left as stored when absent: the import wizard does not edit them. */
  donationsEnabled: z.boolean().optional(),
  donationAmountsCents: donationAmountsSchema.optional(),
  donationRecommendedIndex: donationRecommendedSchema.optional(),
  donationDescriptionLexical: LEXICAL_STATE_SCHEMA.nullish(),
  tagIds: z.array(z.string()),
  scheduleItems: SCHEDULE_ITEM_INPUT,
  /** Who hears this gig's cues. */
  notifyUserIds: z
    .array(z.string().min(1))
    .describe("The complete list. Anyone left out stops hearing the cues."),
});

type GigEdit = { id: string } & Partial<z.output<typeof GIG_EDITOR_FIELDS>>;

/** Which shelf of finished gigs `getPast` reads. */
const PAST_GIG_KIND = z.enum(["OURS", "AFFILIATED"]);

/** Which of a gig's two posters: the portrait one, or the wide one. */
const POSTER_SLOT = z.enum(["poster", "wide"]);
type PosterSlot = z.infer<typeof POSTER_SLOT>;

const POSTER_COLUMNS = {
  posterFileUploadId: true,
  widePosterFileUploadId: true,
} satisfies Prisma.GigSelect;

type PosterColumns = {
  posterFileUploadId: string | null;
  widePosterFileUploadId: string | null;
};

const posterInSlot = (gig: PosterColumns, slot: PosterSlot) =>
  slot === "wide" ? gig.widePosterFileUploadId : gig.posterFileUploadId;

const posterSlotData = (
  slot: PosterSlot,
  fileUploadId: string | null,
): Prisma.GigUpdateInput =>
  slot === "wide"
    ? { widePosterFileUploadId: fileUploadId }
    : { posterFileUploadId: fileUploadId };

const uniqueStrings = (values: string[]): string[] => [...new Set(values)];

const normalizeRole = (role: string | null | undefined): string | null =>
  role?.trim() ? role.trim() : null;

const normalizeText = (value: string | null | undefined): string | null =>
  value?.trim() ? value.trim() : null;

/**
 * Leads, deduplicated and longest first, so "5, 5, 15" is two warnings and the
 * order they appear in matches the order they arrive.
 */
const uniqueLeads = (minutes: number[]): number[] =>
  [...new Set(minutes)].sort((a, b) => b - a);

/** One run sheet row's columns. `sortOrder` comes from the submitted order. */
const scheduleItemData = (row: ScheduleItemInput[number], index: number) => ({
  kind: row.kind,
  label: normalizeText(row.label),
  role: normalizeRole(row.role),
  startsAt: row.startsAt ?? null,
  endsAt: row.endsAt ?? null,
  notes: normalizeText(row.notes),
  leadMinutes: uniqueLeads(row.leadMinutes),
  sortOrder: index,
});

/** Every distinct artist named by a run sheet, for reference checks. */
const artistIdsIn = (rows: ScheduleItemInput): string[] =>
  uniqueStrings(rows.flatMap((row) => row.artistProfileIds));

/**
 * The columns a public line-up is allowed to be built from. Times are absent by
 * construction except where ordering needs them, and ordering is the only thing
 * they are used for — see `toPublicLineUp`.
 */
/** Who is tagged in each gig media row, for the editor and the gig page. */
const MEDIA_ARTISTS_INCLUDE = {
  artists: {
    orderBy: { createdAt: "asc" },
    select: {
      artistProfile: {
        select: {
          id: true,
          handle: true,
          displayName: true,
          isPublished: true,
          avatarFileId: true,
        },
      },
    },
  },
  people: { orderBy: { createdAt: "asc" }, select: { name: true } },
} satisfies Prisma.GigMediaInclude;

const LINE_UP_SELECT = {
  id: true,
  kind: true,
  role: true,
  startsAt: true,
  sortOrder: true,
  artists: {
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      artistProfile: {
        select: {
          id: true,
          handle: true,
          displayName: true,
          avatarFileId: true,
          tagline: true,
          isPublished: true,
          claimStatus: true,
        },
      },
    },
  },
} satisfies Prisma.GigScheduleItemSelect;

/**
 * Swaps a gig's run sheet rows for its public line-up. The line-up is one of
 * the things a TBA gig withholds, from everyone but an admin.
 */
const withLineUp = <
  T extends { isTba: boolean; scheduleItems: LineUpSource[] },
>(
  gig: T,
  isAdmin: boolean,
) => {
  const { scheduleItems, ...rest } = gig;
  return {
    ...rest,
    lineUp: isAdmin || !gig.isTba ? toPublicLineUp(scheduleItems) : [],
  };
};

/** What a gig shows of its venue. */
const VENUE_SELECT = {
  id: true,
  name: true,
  address: true,
  logoFileId: true,
} satisfies Prisma.VenueSelect;

/**
 * Fails cleanly on ids that no longer exist, rather than letting the write hit
 * a foreign key and surface as an opaque 500.
 */
const assertReferencesExist = async (
  db: GigsContext["db"],
  {
    tagIds,
    artistProfileIds,
    userIds = [],
    venueId,
  }: {
    tagIds: string[];
    artistProfileIds: string[];
    userIds?: string[];
    venueId?: string | null;
  },
) => {
  if (venueId && !(await db.venue.count({ where: { id: venueId } }))) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "That venue no longer exists",
    });
  }
  if (userIds.length > 0) {
    const found = await db.user.count({ where: { id: { in: userIds } } });
    if (found !== userIds.length) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "One or more of those people no longer has an account",
      });
    }
  }
  if (tagIds.length > 0) {
    const found = await db.gigTag.count({ where: { id: { in: tagIds } } });
    if (found !== tagIds.length) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "One or more of those tags no longer exists",
      });
    }
  }
  if (artistProfileIds.length > 0) {
    const found = await db.artistProfile.count({
      where: { id: { in: artistProfileIds } },
    });
    if (found !== artistProfileIds.length) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "One or more of those artist profiles no longer exists",
      });
    }
  }
};

type FileUploadInfo = {
  id: string;
  url: string;
  name: string;
  mimeType: string;
  status: string;
  size: number;
  width: number | null;
  height: number | null;
  createdAt: Date;
  uploadedBy: { id: string; name: string; email: string } | null;
} | null;

type EnrichedMedia = GigMedia & { fileUpload: FileUploadInfo };

const TBA_TITLE = "TBA...";

type GigsContext = {
  session?: { user?: { id: string } } | null;
  db: typeof import("~/server/db").db;
};

const isAdminSession = async (ctx: GigsContext): Promise<boolean> => {
  const userId = ctx.session?.user?.id;
  if (!userId) return false;
  const user = await ctx.db.user.findUnique({
    where: { id: userId },
    include: { permissions: true },
  });
  return user ? userHasPermission(user, "ADMIN") : false;
};

/** The parts of an enriched gig `forPublic` reads. */
type PublicGigInput = {
  id: string;
  isTba: boolean;
  tbaText: string | null;
  posterFileUploadId: string | null;
  posterFileUpload: FileUploadInfo;
  media: EnrichedMedia[];
  gigTags: unknown[];
};

/**
 * A gig as a public procedure hands it to anybody who is not an admin.
 *
 * Every gig loses who uploaded its files, which the enrichment helpers attach
 * for the admin, and its poster is cut down to the one thing a page draws.
 *
 * A TBA gig also loses everything it withholds. Its poster becomes the
 * server-blurred teaser and the poster's file id goes with it, because either
 * the id or the file's URL opens the real thing. Its announce time goes too:
 * when the secret comes out is part of the secret.
 */
const forPublic = <T extends PublicGigInput>(gig: T) => {
  const poster = gig.posterFileUpload;
  const media = gig.media.map((item) => ({
    ...item,
    fileUpload: item.fileUpload && { ...item.fileUpload, uploadedBy: null },
  }));

  if (!gig.isTba) {
    return {
      ...gig,
      media,
      announceAt: null,
      posterFileUpload: poster && { url: poster.url },
    };
  }

  return {
    ...gig,
    title: getTbaText(gig.tbaText, TBA_TITLE),
    subtitle: "",
    venue: null,
    venueId: null,
    shortDescription: "",
    descriptionLexical: null,
    ticketLink: null,
    gigStartTime: new Date(0),
    gigEndTime: null,
    announceAt: null,
    gigTags: [] as T["gigTags"],
    media: [] as typeof media,
    posterFileUploadId: null,
    // The wide poster is the real thing too, and has no teaser.
    widePosterFileUploadId: null,
    widePosterUrl: null,
    // The slug is the title in another form.
    slug: null,
    posterFileUpload:
      poster && gig.posterFileUploadId
        ? { url: teaserPosterUrl(gig.id, gig.posterFileUploadId) }
        : null,
  };
};

/**
 * A draft gig is not on the site. Unlike a TBA gig, which is a real gig
 * with its details withheld, a draft is unfinished work and has nothing worth
 * showing, so it is filtered out in the query rather than redacted afterwards.
 *
 * Admins see drafts, which is how the import wizard previews one before it goes
 * live. That preview is the only place on the site an unpublished gig appears,
 * and it is reached by opening the gig's own URL. Lists use `listVisibleTo`.
 */
const draftsHiddenFrom = (isAdmin: boolean) =>
  isAdmin ? {} : { status: GigStatus.PUBLISHED };

/**
 * "Has finished" and "has not", in SQL.
 *
 * The same rule as `isGigPast`: the end time when there is one, the start when
 * there is not. Both lists used to test `gigEndTime` alone, so a gig with no
 * end time — and most have none — matched neither, and fell out of the upcoming
 * list and the past list at once.
 */
const hasFinished = (now: Date): Prisma.GigWhereInput => ({
  OR: [
    { gigEndTime: { lt: now } },
    { gigEndTime: null, gigStartTime: { lt: now } },
  ],
});

const hasNotFinished = (now: Date): Prisma.GigWhereInput => ({
  OR: [
    { gigEndTime: { gte: now } },
    { gigEndTime: null, gigStartTime: { gte: now } },
  ],
});

/**
 * The window an affiliated gig is listed in: from a day before it starts
 * until it finishes, and never again. That is the whole flag — a night we are
 * on the bill for but do not own, which we will plug on the day and then would
 * rather not have sitting in our archive.
 */
const affiliatedInWindow = (now: Date): Prisma.GigWhereInput => ({
  OR: [
    { isAffiliated: false },
    {
      gigStartTime: { lte: new Date(now.getTime() + AFFILIATED_LEAD_MS) },
      ...hasNotFinished(now),
    },
  ],
});

/**
 * What a forward-looking list may contain: not a draft, and not an affiliated
 * gig outside its window. Past lists do not use this — `getPast` picks a shelf
 * by flag instead, and an affiliated night that has been and gone belongs on
 * one of them rather than nowhere.
 *
 * An admin sees past that, because the site is where they check their own work
 * — but the rows they get and nobody else does are the ones `gigOffSiteNotice`
 * puts a banner on, so "why is this here" is answered on the card rather than
 * left to be mistaken for a gig the public can see. The two must agree: that
 * function is the same rule in JavaScript, and `gig-visibility.test.ts` holds
 * them together.
 *
 * Spread into the `where` of every list. It nests under `AND` so that it cannot
 * collide with a query's own top-level `OR` — `getUpcoming` and `getPast` both
 * have one, and a second `OR` key would silently replace it.
 */
const listVisibleTo = (isAdmin: boolean, now: Date): Prisma.GigWhereInput =>
  isAdmin
    ? {}
    : { AND: [{ status: GigStatus.PUBLISHED }, affiliatedInWindow(now)] };

/**
 * Announced dates in date order, then everything unannounced.
 *
 * A TBA gig carries a placeholder `gigStartTime`, so sorting the upcoming
 * list on the date alone drops it into the hero slot. The unannounced ones go
 * in id order, which is creation order: left in date order they would give
 * away which of them comes first.
 */
const announcedFirst = <T extends { id: string; isTba: boolean }>(
  gigs: T[],
): T[] => [
  ...gigs.filter((gig) => !gig.isTba),
  ...gigs.filter((gig) => gig.isTba).sort((a, b) => a.id.localeCompare(b.id)),
];

async function getFileUploadInfoById(
  db: any,
  fileUploadId: string | null,
): Promise<FileUploadInfo> {
  if (!fileUploadId) return null;

  const fileUpload = await db.file_upload.findUnique({
    where: { id: fileUploadId },
    select: {
      id: true,
      url: true,
      name: true,
      mimeType: true,
      status: true,
      size: true,
      width: true,
      height: true,
      createdAt: true,
      userId: true,
    },
  });

  if (!fileUpload) return null;
  if (
    [FileUploadStatus.DELETED, FileUploadStatus.SOFT_DELETED].includes(
      fileUpload.status,
    )
  )
    return null;

  const uploadedBy = fileUpload.userId
    ? await db.user.findUnique({
        where: { id: fileUpload.userId },
        select: { id: true, name: true, email: true },
      })
    : null;

  return {
    ...fileUpload,
    uploadedBy,
  };
}

/**
 * Helper to enrich multiple gigs with poster file upload data
 */
async function enrichGigsWithPosterFileUploads<
  T extends { posterFileUploadId: string | null },
>(db: any, gigs: T[]): Promise<(T & { posterFileUpload: FileUploadInfo })[]> {
  const posterFileIds = Array.from(
    new Set(
      gigs
        .map((g) => g.posterFileUploadId)
        .filter((id): id is string => id !== null),
    ),
  );

  if (posterFileIds.length === 0) {
    return gigs.map((g) => ({ ...g, posterFileUpload: null }));
  }

  const fileUploads = await db.file_upload.findMany({
    where: {
      id: { in: posterFileIds },
      status: {
        notIn: [FileUploadStatus.DELETED, FileUploadStatus.SOFT_DELETED],
      },
    },
    select: {
      id: true,
      url: true,
      name: true,
      mimeType: true,
      status: true,
      size: true,
      width: true,
      height: true,
      createdAt: true,
      userId: true,
    },
  });

  const userIds = fileUploads
    .map((f: any) => f.userId)
    .filter((id: string | null): id is string => id !== null);

  const users =
    userIds.length > 0
      ? await db.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, email: true },
        })
      : [];

  const userMap = new Map(users.map((u: any) => [u.id, u]));

  const posterMap = new Map<string, FileUploadInfo>(
    fileUploads.map((f: any) => [
      f.id,
      {
        ...f,
        uploadedBy: f.userId ? (userMap.get(f.userId) ?? null) : null,
      },
    ]),
  );

  return gigs.map((g) => ({
    ...g,
    posterFileUpload: g.posterFileUploadId
      ? (posterMap.get(g.posterFileUploadId) ?? null)
      : null,
  }));
}

/**
 * Adds each gig's wide poster URL, or null without one. Only `getUpcoming`
 * needs it, for the /gigs hero. `forPublic` still drops it from a TBA gig.
 */
async function withWidePosterUrls<
  T extends { widePosterFileUploadId: string | null },
>(db: typeof import("~/server/db").db, gigs: T[]) {
  const ids = gigs.flatMap((g) =>
    g.widePosterFileUploadId ? [g.widePosterFileUploadId] : [],
  );
  const files = ids.length
    ? await db.file_upload.findMany({
        where: { id: { in: ids }, status: FileUploadStatus.OK },
        select: { id: true, url: true },
      })
    : [];
  const urls = new Map(files.map((f) => [f.id, f.url]));
  return gigs.map((g) => ({
    ...g,
    widePosterUrl: g.widePosterFileUploadId
      ? (urls.get(g.widePosterFileUploadId) ?? null)
      : null,
  }));
}

/**
 * Helper to enrich gig media with file upload data
 * Uses for="gig_media" and forId=mediaId to find associated files
 */
async function enrichMediaWithFileUploads<T extends GigMedia>(
  db: any,
  media: T[],
): Promise<(T & { fileUpload: FileUploadInfo })[]> {
  const fileUploadIds = media
    .map((m) => m.fileUploadId)
    .filter((id): id is string => id !== null);

  if (fileUploadIds.length === 0) {
    return media.map((m) => ({ ...m, fileUpload: null }));
  }

  const fileUploads = await db.file_upload.findMany({
    where: {
      id: { in: fileUploadIds },
      status: {
        notIn: [FileUploadStatus.DELETED, FileUploadStatus.SOFT_DELETED],
      },
    },
    select: {
      id: true,
      url: true,
      name: true,
      mimeType: true,
      status: true,
      size: true,
      width: true,
      height: true,
      createdAt: true,
      userId: true,
    },
  });

  // Fetch user info for uploads that have a userId
  const userIds = fileUploads
    .map((f: any) => f.userId)
    .filter((id: string | null): id is string => id !== null);

  const users =
    userIds.length > 0
      ? await db.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, email: true },
        })
      : [];

  const userMap = new Map(users.map((u: any) => [u.id, u]));

  const fileUploadMap = new Map<string, FileUploadInfo>(
    fileUploads.map((f: any) => [
      f.id,
      {
        ...f,
        uploadedBy: f.userId ? (userMap.get(f.userId) ?? null) : null,
      },
    ]),
  );

  return media.map((m) => ({
    ...m,
    fileUpload: m.fileUploadId
      ? (fileUploadMap.get(m.fileUploadId) ?? null)
      : null,
  }));
}

/**
 * Helper to enrich multiple gigs with file upload data
 */
async function enrichGigsWithFileUploads<T extends { media: GigMedia[] }>(
  db: any,
  gigs: T[],
): Promise<(Omit<T, "media"> & { media: EnrichedMedia[] })[]> {
  // Collect all file upload IDs from all gigs
  const allFileUploadIds = gigs
    .flatMap((g) => g.media.map((m) => m.fileUploadId))
    .filter((id): id is string => id !== null);

  if (allFileUploadIds.length === 0) {
    return gigs.map((g) => ({
      ...g,
      media: g.media.map((m) => ({ ...m, fileUpload: null })),
    }));
  }

  const fileUploads = await db.file_upload.findMany({
    where: {
      id: { in: allFileUploadIds },
      status: {
        notIn: [FileUploadStatus.DELETED, FileUploadStatus.SOFT_DELETED],
      },
    },
    select: {
      id: true,
      url: true,
      name: true,
      mimeType: true,
      status: true,
      size: true,
      width: true,
      height: true,
      createdAt: true,
      userId: true,
    },
  });

  // Fetch user info for uploads that have a userId
  const userIds = fileUploads
    .map((f: any) => f.userId)
    .filter((id: string | null): id is string => id !== null);

  const users =
    userIds.length > 0
      ? await db.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, email: true },
        })
      : [];

  const userMap = new Map(users.map((u: any) => [u.id, u]));

  const fileUploadMap = new Map<string, FileUploadInfo>(
    fileUploads.map((f: any) => [
      f.id,
      {
        ...f,
        uploadedBy: f.userId ? (userMap.get(f.userId) ?? null) : null,
      },
    ]),
  );

  return gigs.map((g) => ({
    ...g,
    media: g.media.map((m) => ({
      ...m,
      fileUpload: m.fileUploadId
        ? (fileUploadMap.get(m.fileUploadId) ?? null)
        : null,
    })),
  }));
}

/**
 * Write a gig edit in one transaction, so a half-applied save (tags written,
 * run sheet not) is never reachable. Fields left out are left alone, and so
 * are tags, the run sheet and its recipients: each is only touched when
 * given, and then it is the complete desired state, so anything absent from
 * it is removed.
 */
async function saveGig(db: GigsContext["db"], userId: string, input: GigEdit) {
  const {
    id,
    descriptionLexical,
    donationDescriptionLexical,
    tagIds,
    scheduleItems,
    notifyUserIds,
    ...rest
  } = input;
  const wantedTagIds = tagIds && uniqueStrings(tagIds);
  const wantedRecipients = notifyUserIds && uniqueStrings(notifyUserIds);
  const wantedArtistIds = scheduleItems && artistIdsIn(scheduleItems);

  const existing = await db.gig.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      isTba: true,
      gigTags: { select: { id: true, gigTagId: true } },
      scheduleItems: {
        select: {
          id: true,
          artists: {
            select: {
              artistProfileId: true,
              artistProfile: { select: { handle: true } },
            },
          },
        },
      },
    },
  });
  if (!existing) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Gig not found" });
  }

  await assertReferencesExist(db, {
    venueId: rest.venueId,
    tagIds: wantedTagIds ?? [],
    artistProfileIds: wantedArtistIds ?? [],
    userIds: uniqueStrings([
      ...(wantedRecipients ?? []),
      ...(scheduleItems ?? []).flatMap((row) => row.recipientUserIds),
    ]),
  });

  // A row keeps its id across a save, and with it the record of what has
  // already been announced. Only ids we actually hold are honoured, so a
  // stale draft cannot adopt another gig's row.
  const existingItemIds = new Set(existing.scheduleItems.map((row) => row.id));
  const keptItemIds = new Set(
    (scheduleItems ?? []).flatMap((row) =>
      row.id && existingItemIds.has(row.id) ? [row.id] : [],
    ),
  );
  const removedItems = scheduleItems
    ? existing.scheduleItems.filter((row) => !keptItemIds.has(row.id))
    : [];

  const hadArtistIds = new Set(
    existing.scheduleItems.flatMap((row) =>
      row.artists.map((artist) => artist.artistProfileId),
    ),
  );
  const addedArtistIds = (wantedArtistIds ?? []).filter(
    (artistProfileId) => !hadArtistIds.has(artistProfileId),
  );
  // Somebody is off the bill when no slot names them any more, not merely
  // when the slot they were in went away — a back to back that loses one
  // name keeps the other.
  const removedArtists = wantedArtistIds
    ? [...hadArtistIds]
        .filter((artistProfileId) => !wantedArtistIds.includes(artistProfileId))
        .map((artistProfileId) => ({
          artistProfileId,
          handle: existing.scheduleItems
            .flatMap((row) => row.artists)
            .find((artist) => artist.artistProfileId === artistProfileId)
            ?.artistProfile.handle,
        }))
    : [];

  // Legacy rows: `gig_tag_relationship` has no unique constraint, so the
  // same tag can appear twice. Keep the first row per tag and drop the rest.
  const firstTagRowIds = new Map<string, string>();
  const duplicateTagRowIds: string[] = [];
  for (const row of existing.gigTags) {
    if (firstTagRowIds.has(row.gigTagId)) duplicateTagRowIds.push(row.id);
    else firstTagRowIds.set(row.gigTagId, row.id);
  }

  // Only re-claimed when the editor sends one, so a partial update that
  // renames the gig keeps its URL.
  const slug =
    rest.slug === undefined
      ? undefined
      : await claimGigSlug(db, {
          gigId: id,
          slug: rest.slug,
          title: rest.title ?? existing.title,
        });

  await db.$transaction(async (tx) => {
    await tx.gig.update({
      where: { id },
      data: {
        ...rest,
        slug,
        // An announce time means nothing on a gig that is not TBA.
        announceAt: (rest.isTba ?? existing.isTba) ? rest.announceAt : null,
        descriptionLexical: toLexicalJsonInput(descriptionLexical),
        donationDescriptionLexical: toLexicalJsonInput(
          donationDescriptionLexical,
        ),
      },
    });

    if (wantedTagIds) {
      // Spelled out rather than leaning on `notIn: []` semantics: clearing
      // every tag has to actually clear every tag.
      await tx.gigTagRelationship.deleteMany({
        where:
          wantedTagIds.length > 0
            ? {
                gigId: id,
                OR: [
                  { gigTagId: { notIn: wantedTagIds } },
                  { id: { in: duplicateTagRowIds } },
                ],
              }
            : { gigId: id },
      });
      const newTagIds = wantedTagIds.filter(
        (tagId) => !firstTagRowIds.has(tagId),
      );
      if (newTagIds.length > 0) {
        await tx.gigTagRelationship.createMany({
          data: newTagIds.map((gigTagId) => ({ gigId: id, gigTagId })),
        });
      }
    }

    if (removedItems.length > 0) {
      await tx.gigScheduleItem.deleteMany({
        where: { id: { in: removedItems.map((row) => row.id) } },
      });
    }

    // Sequential on purpose: `sortOrder` comes from the submitted order and
    // (gigId, sortOrder) is a plain index, so transient overlap is fine.
    for (const [index, row] of (scheduleItems ?? []).entries()) {
      const data = scheduleItemData(row, index);
      const recipients = uniqueStrings(row.recipientUserIds);
      const itemId =
        row.id && existingItemIds.has(row.id)
          ? (
              await tx.gigScheduleItem.update({
                where: { id: row.id },
                data,
                select: { id: true },
              })
            ).id
          : (
              await tx.gigScheduleItem.create({
                data: { ...data, gigId: id },
                select: { id: true },
              })
            ).id;

      // Reconciled rather than replaced: a row carries the booking's fee and
      // its contract, and deleting it would take both. Billing order changes
      // as often as the line-up does, so every row that stays is re-sorted.
      const artists = uniqueStrings(row.artistProfileIds);
      await tx.gigSetArtist.deleteMany({
        where: { itemId, artistProfileId: { notIn: artists } },
      });
      for (const [billing, artistProfileId] of artists.entries()) {
        await tx.gigSetArtist.upsert({
          where: { itemId_artistProfileId: { itemId, artistProfileId } },
          create: { itemId, artistProfileId, sortOrder: billing },
          update: { sortOrder: billing },
        });
      }

      await tx.gigScheduleRecipient.deleteMany({
        where:
          recipients.length > 0
            ? { itemId, userId: { notIn: recipients } }
            : { itemId },
      });
      if (recipients.length > 0) {
        await tx.gigScheduleRecipient.createMany({
          data: recipients.map((userId) => ({ itemId, userId })),
          skipDuplicates: true,
        });
      }
    }

    if (wantedRecipients) {
      await tx.gigNotifyRecipient.deleteMany({
        where:
          wantedRecipients.length > 0
            ? { gigId: id, userId: { notIn: wantedRecipients } }
            : { gigId: id },
      });
      if (wantedRecipients.length > 0) {
        await tx.gigNotifyRecipient.createMany({
          data: wantedRecipients.map((userId) => ({ gigId: id, userId })),
          skipDuplicates: true,
        });
      }
    }
  });

  const title = rest.title ?? existing.title;
  await logUserActivity(
    ActivityType.GIG_UPDATED,
    `Updated gig "${title}"`,
    userId,
    undefined,
    { gigId: id },
  );
  for (const artistProfileId of addedArtistIds) {
    await logUserActivity(
      ActivityType.GIG_ARTIST_ADDED,
      `Added an artist to gig "${title}"`,
      userId,
      undefined,
      { gigId: id, artistProfileId },
    );
  }
  for (const row of removedArtists) {
    await logUserActivity(
      ActivityType.GIG_ARTIST_REMOVED,
      `Removed @${row.handle ?? "someone"} from gig "${title}"`,
      userId,
      undefined,
      { gigId: id, artistProfileId: row.artistProfileId },
    );
  }

  return { ok: true as const };
}

/**
 * A gig's run sheet in the shape `SCHEDULE_ROW` takes, by row id, for
 * `update` to fill in what a row edit leaves out.
 */
async function storedRunSheet(db: GigsContext["db"], gigId: string) {
  const rows = await db.gigScheduleItem.findMany({
    where: { gigId },
    select: {
      id: true,
      kind: true,
      label: true,
      role: true,
      startsAt: true,
      endsAt: true,
      notes: true,
      leadMinutes: true,
      artists: {
        orderBy: { sortOrder: "asc" },
        select: { artistProfileId: true },
      },
      recipients: { select: { userId: true } },
    },
  });
  return new Map(
    rows.map(({ artists, recipients, ...row }) => [
      row.id,
      {
        ...row,
        artistProfileIds: artists.map((artist) => artist.artistProfileId),
        recipientUserIds: recipients.map((recipient) => recipient.userId),
      },
    ]),
  );
}

export const gigsRouter = createTRPCRouter({
  /**
   * Every gig, for the admin gigs table and the home page arranger.
   *
   * Admin only. It used to be public and redacted, but its search matched the
   * real titles of TBA gigs, so a stranger could guess at a secret title and
   * watch whether a row came back.
   */
  getAll: adminProcedure
    .input(
      z
        .object({
          search: z.string().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const search = input?.search?.toLowerCase().trim();

      const where = search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" as const } },
              {
                subtitle: { contains: search, mode: "insensitive" as const },
              },
              {
                shortDescription: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
            ],
          }
        : {};

      const gigs = await ctx.db.gig.findMany({
        where,
        orderBy: { gigStartTime: "desc" },
        include: {
          media: {
            orderBy: [
              { section: "asc" },
              { sortOrder: "asc" },
              { createdAt: "asc" },
            ],
          },
          gigTags: {
            include: {
              gigTag: true,
            },
          },
          scheduleItems: { select: LINE_UP_SELECT },
        },
      });

      const enriched = await enrichGigsWithFileUploads(
        ctx.db,
        gigs.map((gig) => withLineUp(gig, true)),
      );
      return enrichGigsWithPosterFileUploads(ctx.db, enriched);
    }),

  getUpcoming: publicProcedure.query(async ({ ctx }) => {
    const now = new Date();
    const isAdmin = await isAdminSession(ctx);
    const gigs = await ctx.db.gig.findMany({
      where: {
        ...listVisibleTo(isAdmin, now),
        // A TBA gig is a date nobody has picked yet, but
        // `gigStartTime` is not nullable, so it carries a placeholder — and a
        // placeholder in the past used to drop it out of here and into the past
        // list, where it rendered as a show that happened in 1970. It belongs
        // here regardless of what its stand-in date says.
        OR: [hasNotFinished(now), { isTba: true }],
      },
      orderBy: [{ gigStartTime: "asc" }],
      include: {
        media: {
          orderBy: [
            { section: "asc" },
            { sortOrder: "asc" },
            { createdAt: "asc" },
          ],
        },
        gigTags: {
          include: {
            gigTag: true,
          },
        },
        scheduleItems: { select: LINE_UP_SELECT },
      },
    });

    const enriched = await enrichGigsWithFileUploads(
      ctx.db,
      gigs.map((gig) => withLineUp(gig, isAdmin)),
    );
    const withPosters = announcedFirst(
      await withWidePosterUrls(
        ctx.db,
        await enrichGigsWithPosterFileUploads(ctx.db, enriched),
      ),
    );
    return isAdmin ? withPosters : withPosters.map(forPublic);
  }),

  /**
   * Finished gigs, on one of two shelves.
   *
   * `OURS` is the archive: our own nights. `AFFILIATED` is the ones we were
   * only on the bill for, which the gigs page keeps in its own tab — off the
   * archive, as the flag requires, but not gone.
   *
   * The two are disjoint and neither depends on who is looking. An admin used
   * to find affiliated nights in the archive as well, on the strength of the
   * blanket admin exemption in `listVisibleTo`, which is not wanted now that
   * they have a shelf of their own.
   */
  getPast: publicProcedure
    .input(
      z
        .object({
          limit: z.number().optional(),
          kind: PAST_GIG_KIND.default("OURS"),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const now = new Date();
      const isAdmin = await isAdminSession(ctx);
      const kind = input?.kind ?? "OURS";

      const gigs = await ctx.db.gig.findMany({
        where: {
          ...draftsHiddenFrom(isAdmin),
          ...hasFinished(now),
          // See `getUpcoming`: an unannounced date has not been and gone.
          isTba: false,
          isAffiliated: kind === "AFFILIATED",
        },
        // Newest first by the date the page shows. Not `gigEndTime`: it is
        // optional, and Postgres puts nulls first on a descending order, so
        // gigs with no end time jumped to the top.
        orderBy: [{ pastSortOrder: "asc" }, { gigStartTime: "desc" }],
        include: {
          media: {
            orderBy: [
              { section: "asc" },
              { sortOrder: "asc" },
              { createdAt: "asc" },
            ],
          },
          gigTags: {
            include: {
              gigTag: true,
            },
          },
          scheduleItems: { select: LINE_UP_SELECT },
        },
        take: input?.limit,
      });

      const enriched = await enrichGigsWithFileUploads(
        ctx.db,
        gigs.map((gig) => withLineUp(gig, isAdmin)),
      );
      const withPosters = await enrichGigsWithPosterFileUploads(
        ctx.db,
        enriched,
      );
      return isAdmin ? withPosters : withPosters.map(forPublic);
    }),

  getToday: publicProcedure.query(async ({ ctx }) => {
    // Use UTC time for all comparisons
    const now = new Date();
    const startDate = getTodayRangeStart();
    const endDate = getTodayRangeEnd();
    const isAdmin = await isAdminSession(ctx);

    const todayGigs = await ctx.db.gig.findMany({
      where: {
        ...listVisibleTo(isAdmin, now),
        // A TBA gig is never "on now": turning up here would give away its date.
        ...(isAdmin ? {} : { isTba: false }),
        // gigStartTime: {
        //   gte: startDate,
        //   lt: endDate,
        // },
      },
      orderBy: { gigStartTime: "asc" },
      include: {
        media: {
          orderBy: [
            { section: "asc" },
            { sortOrder: "asc" },
            { createdAt: "asc" },
          ],
        },
        gigTags: {
          include: {
            gigTag: true,
          },
        },
      },
    });

    const filteredGigs = todayGigs.filter((gig) => isGigHappeningNow(gig));
    const enrichedGigs = await enrichGigsWithFileUploads(ctx.db, filteredGigs);
    const withPosters = await enrichGigsWithPosterFileUploads(
      ctx.db,
      enrichedGigs,
    );

    return isAdmin ? withPosters : withPosters.map(forPublic);
  }),

  /**
   * One gig, for anybody.
   *
   * The line-up is assembled from a select narrow enough that a set time, a
   * note or a non-set cue has nowhere to be. Admins do not get more here; they
   * get `getForEditor`, which is a different procedure with a different guard,
   * so "who can see the run sheet" is answered by tRPC rather than by a branch
   * inside a query somebody has to keep correct.
   */
  getById: publicProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      // The page URL may carry a title slug instead of the cuid.
      const isAdmin = await isAdminSession(ctx);
      const gigId = await resolveGigId(
        ctx.db,
        input.id,
        draftsHiddenFrom(isAdmin),
      );
      const gig = gigId
        ? await ctx.db.gig.findFirst({
            where: { id: gigId, ...draftsHiddenFrom(isAdmin) },
            include: {
              media: {
                orderBy: [
                  { section: "asc" },
                  { sortOrder: "asc" },
                  { createdAt: "asc" },
                ],
                include: MEDIA_ARTISTS_INCLUDE,
              },
              gigTags: { include: { gigTag: true } },
              scheduleItems: { select: LINE_UP_SELECT },
              venue: { select: VENUE_SELECT },
            },
          })
        : null;

      if (!gig) return null;

      const enrichedMedia = await enrichMediaWithFileUploads(ctx.db, gig.media);
      const posterFileUpload = await getFileUploadInfoById(
        ctx.db,
        gig.posterFileUploadId ?? null,
      );

      const result = {
        ...withLineUp(gig, isAdmin),
        descriptionLexical: await resolveLinkTags(
          ctx.db,
          gig.descriptionLexical,
        ),
        media: enrichedMedia,
        posterFileUpload,
      };

      return isAdmin ? result : forPublic(result);
    }),

  /**
   * Everything the gig editor owns, including the run sheet.
   *
   * Admin-only and deliberately separate from `getById`: the run sheet is
   * internal, and the cheapest way to keep it internal is for the public
   * procedure to have no code path that returns it.
   */
  getForEditor: adminProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const gig = await ctx.db.gig.findUnique({
        where: { id: input.id },
        include: {
          media: {
            orderBy: [
              { section: "asc" },
              { sortOrder: "asc" },
              { createdAt: "asc" },
            ],
            include: MEDIA_ARTISTS_INCLUDE,
          },
          gigTags: { include: { gigTag: true } },
          venue: { select: VENUE_SELECT },
          scheduleItems: {
            orderBy: { sortOrder: "asc" },
            include: {
              artists: {
                orderBy: { sortOrder: "asc" },
                select: {
                  artistProfile: {
                    select: {
                      id: true,
                      handle: true,
                      displayName: true,
                      avatarFileId: true,
                      isPublished: true,
                      claimStatus: true,
                    },
                  },
                },
              },
              recipients: { select: { userId: true } },
              // Which cues have already gone out, so "running late" can leave
              // them alone and the row can say it has been announced.
              fires: {
                select: { offsetMinutes: true, skipped: true, createdAt: true },
              },
            },
          },
          notifyRecipients: { select: { userId: true } },
          // For seeding the doors row, and for the wizards to see whether the gig
          // already sells tickets. The two are independent afterwards.
          ticketEvents: { select: { id: true, doorsAt: true, status: true } },
        },
      });

      if (!gig) return null;

      const enrichedMedia = await enrichMediaWithFileUploads(ctx.db, gig.media);
      const [posterFileUpload, widePosterFileUpload] = await Promise.all([
        getFileUploadInfoById(ctx.db, gig.posterFileUploadId),
        getFileUploadInfoById(ctx.db, gig.widePosterFileUploadId),
      ]);

      return {
        ...gig,
        media: enrichedMedia,
        posterFileUpload,
        widePosterFileUpload,
      };
    }),

  create: adminProcedure
    .input(
      z.object({
        title: z.string().min(1),
        subtitle: z.string().min(1),
        slug: SLUG_INPUT,
        shortDescription: z.string().optional(),
        descriptionLexical: LEXICAL_STATE_SCHEMA.optional().nullable(),
        isTba: z
          .boolean()
          .optional()
          .describe(
            "Public, but shown as to be announced with its details held back. Not a draft.",
          ),
        /** Only kept on a TBA gig. */
        announceAt: z.date().nullish(),
        tbaText: z.string().trim().max(120).nullish(),
        isAffiliated: z.boolean().optional(),
        venueId: z.string().nullish(),
        gigStartTime: z.date(),
        gigEndTime: z.date().optional(),
        showGalleryBeforeGig: z.boolean().optional(),
        ticketLink: z.string().optional(),
        /** Off unless asked for. See `~/lib/donations.ts`. */
        donationsEnabled: z.boolean().optional(),
        donationAmountsCents: donationAmountsSchema.optional(),
        donationRecommendedIndex: donationRecommendedSchema.optional(),
        donationDescriptionLexical: LEXICAL_STATE_SCHEMA.nullish(),
        /**
         * The editor always creates live gigs. A draft is kept out of every
         * public list until `gigImport.publish`, which Will GPT uses when asked
         * for drafts.
         */
        status: z
          .enum(GigStatus)
          .default(GigStatus.PUBLISHED)
          .describe(
            "DRAFT keeps the gig off the site until it is published. Defaults to PUBLISHED, live straight away.",
          ),
        /** Tags picked before the gig existed. */
        tagIds: z.array(z.string()).default([]),
        /** Run sheet built before the gig existed, in running order. */
        scheduleItems: SCHEDULE_ITEM_INPUT.default([]),
        /** Who hears this gig's cues. */
        notifyUserIds: z.array(z.string().min(1)).default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const {
        descriptionLexical,
        donationDescriptionLexical,
        tagIds,
        scheduleItems,
        notifyUserIds,
        ...rest
      } = input;
      const wantedTagIds = uniqueStrings(tagIds);
      const wantedRecipients = uniqueStrings(notifyUserIds);

      await assertReferencesExist(ctx.db, {
        venueId: rest.venueId,
        tagIds: wantedTagIds,
        artistProfileIds: artistIdsIn(scheduleItems),
        userIds: uniqueStrings([
          ...wantedRecipients,
          ...scheduleItems.flatMap((row) => row.recipientUserIds),
        ]),
      });

      const slug = await claimGigSlug(ctx.db, {
        slug: rest.slug,
        title: rest.title,
      });

      // Nested writes, so a gig never lands without the tags and run sheet that
      // were saved alongside it.
      const created = await ctx.db.gig.create({
        data: {
          ...rest,
          slug,
          announceAt: rest.isTba ? (rest.announceAt ?? null) : null,
          descriptionLexical: toLexicalJsonInput(descriptionLexical),
          donationDescriptionLexical: toLexicalJsonInput(
            donationDescriptionLexical,
          ),
          ...(wantedTagIds.length > 0
            ? {
                gigTags: {
                  create: wantedTagIds.map((gigTagId) => ({ gigTagId })),
                },
              }
            : {}),
          ...(scheduleItems.length > 0
            ? {
                scheduleItems: {
                  create: scheduleItems.map((row, index) => ({
                    ...scheduleItemData(row, index),
                    artists: {
                      create: uniqueStrings(row.artistProfileIds).map(
                        (artistProfileId, billing) => ({
                          artistProfileId,
                          sortOrder: billing,
                        }),
                      ),
                    },
                    recipients: {
                      create: uniqueStrings(row.recipientUserIds).map(
                        (userId) => ({ userId }),
                      ),
                    },
                  })),
                },
              }
            : {}),
          ...(wantedRecipients.length > 0
            ? {
                notifyRecipients: {
                  create: wantedRecipients.map((userId) => ({ userId })),
                },
              }
            : {}),
        },
      });

      await logUserActivity(
        ActivityType.GIG_CREATED,
        `Created gig "${created.title}"`,
        ctx.session.user.id,
        undefined,
        {
          gigId: created.id,
          tagCount: wantedTagIds.length,
          artistCount: artistIdsIn(scheduleItems).length,
        },
      );

      return created;
    }),

  /**
   * Change some of a gig and leave the rest as it is: any field of `saveAll`,
   * and only the fields given are written. For Will GPT, which would otherwise
   * have to resend the whole gig to change its title.
   *
   * `scheduleItems`, when given, is the run sheet in running order, but a row
   * naming a saved row's id only carries what changes about it. It has to name
   * every saved row, with `remove: true` on the ones to delete, so a row left
   * out by mistake is refused rather than deleted. Tags have their own
   * procedures, `assignTag` and `removeTag`.
   */
  update: adminProcedure
    .input(
      patchOf(
        GIG_EDITOR_FIELDS.omit({ tagIds: true, scheduleItems: true }),
      ).extend({
        id: z.string(),
        scheduleItems: z
          .array(
            patchOf(SCHEDULE_ROW).extend({
              remove: z.boolean().optional().describe("Delete this row."),
            }),
          )
          .optional()
          .describe(
            "The whole run sheet in running order. Name every saved row by id, giving only the fields that change, or remove: true to delete it. A row without an id is new and needs kind and, for a SET, artistProfileIds.",
          ),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { scheduleItems, ...fields } = input;
      if (!scheduleItems) {
        return saveGig(ctx.db, ctx.session.user.id, fields);
      }

      const stored = await storedRunSheet(ctx.db, input.id);
      const named = new Set(scheduleItems.map((row) => row.id));
      const missing = [...stored.keys()].filter((rowId) => !named.has(rowId));
      if (missing.length > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `scheduleItems leaves out saved rows ${missing.join(", ")}. List every row, with remove: true on the ones to delete.`,
        });
      }
      return saveGig(ctx.db, ctx.session.user.id, {
        ...fields,
        scheduleItems: patchRows(SCHEDULE_ITEM_INPUT, stored, scheduleItems),
      });
    }),

  /**
   * Everything the gig editor owns, written in one transaction: core fields,
   * date/time, tags, the run sheet and who hears it. The editor commits all of
   * it behind a single Save. `tagIds`, `scheduleItems` and `notifyUserIds` are
   * the complete desired state; anything absent from them is removed.
   */
  saveAll: adminProcedure
    .input(GIG_EDITOR_FIELDS.extend({ id: z.string() }))
    .mutation(({ ctx, input }) =>
      saveGig(ctx.db, ctx.session.user.id, {
        ...input,
        // The editor clears the announce time by leaving it out.
        announceAt: input.announceAt ?? null,
      }),
    ),

  delete: adminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const deleted = await ctx.db.gig.delete({
        where: { id: input.id },
      });
      await logUserActivity(
        ActivityType.GIG_DELETED,
        `Deleted gig "${deleted.title}"`,
        ctx.session.user.id,
        undefined,
        { gigId: deleted.id },
      );
      return deleted;
    }),

  // Media management endpoints

  /**
   * Add media via URL (legacy support)
   */
  addMedia: adminProcedure
    .input(
      z.object({
        gigId: z.string(),
        type: z.enum(["photo", "video"]),
        url: z.string().url(),
        section: z.enum(["featured", "gallery"]).default("gallery"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Get max sort order for section
      const maxOrder = await ctx.db.gigMedia.aggregate({
        where: { gigId: input.gigId, section: input.section },
        _max: { sortOrder: true },
      });

      return ctx.db.gigMedia.create({
        data: {
          gigId: input.gigId,
          type: input.type,
          url: input.url,
          section: input.section,
          sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
        },
      });
    }),

  /**
   * Update media properties
   */
  updateMedia: adminProcedure
    .input(
      z.object({
        id: z.string(),
        type: z.enum(["photo", "video"]).optional(),
        url: z.string().url().optional(),
        section: z.enum(["featured", "gallery"]).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;

      // If moving to a new section, get max sort order for that section
      if (data.section) {
        const media = await ctx.db.gigMedia.findUnique({ where: { id } });
        if (media && media.section !== data.section) {
          const maxOrder = await ctx.db.gigMedia.aggregate({
            where: { gigId: media.gigId, section: data.section },
            _max: { sortOrder: true },
          });
          const updatedMedia = await ctx.db.gigMedia.update({
            where: { id },
            data: {
              ...data,
              sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
            },
          });
          const enriched = await enrichMediaWithFileUploads(ctx.db, [
            updatedMedia,
          ]);
          return enriched[0];
        }
      }

      const updatedMedia = await ctx.db.gigMedia.update({
        where: { id },
        data,
      });
      const enriched = await enrichMediaWithFileUploads(ctx.db, [updatedMedia]);
      return enriched[0];
    }),

  /** Sets (or, with a blank name, clears) the photo credit on many media at once. */
  setMediaCredit: adminProcedure
    .input(
      z.object({
        ids: z.array(z.string()).min(1).max(10_000),
        credit: photoCreditSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { count } = await ctx.db.gigMedia.updateMany({
        where: { id: { in: input.ids } },
        data: input.credit,
      });
      return { count };
    }),

  /** Tags one artist on every media id given, or untags them. */
  setMediaArtist: adminProcedure
    .input(
      z.object({
        mediaIds: z.array(z.string()).min(1).max(10_000),
        artistProfileId: z.string(),
        tagged: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.tagged) {
        await ctx.db.gigMediaArtist.createMany({
          data: input.mediaIds.map((mediaId) => ({
            mediaId,
            artistProfileId: input.artistProfileId,
          })),
          skipDuplicates: true,
        });
      } else {
        await ctx.db.gigMediaArtist.deleteMany({
          where: {
            mediaId: { in: input.mediaIds },
            artistProfileId: input.artistProfileId,
          },
        });
      }
    }),

  /** Tags someone by name (no artist profile) on every media id given, or untags them. */
  setMediaPerson: adminProcedure
    .input(
      z.object({
        mediaIds: z.array(z.string()).min(1).max(10_000),
        name: z.string().trim().min(1).max(80),
        tagged: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.tagged) {
        await ctx.db.gigMediaPerson.createMany({
          data: input.mediaIds.map((mediaId) => ({
            mediaId,
            name: input.name,
          })),
          skipDuplicates: true,
        });
      } else {
        await ctx.db.gigMediaPerson.deleteMany({
          where: { mediaId: { in: input.mediaIds }, name: input.name },
        });
      }
    }),

  /** Credits used most recently on any gig, so admins can reuse one in a click. */
  recentMediaCredits: adminProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.gigMedia.groupBy({
      by: ["creditName", "creditUrl"],
      where: { creditName: { not: null } },
      _max: { updatedAt: true },
      orderBy: { _max: { updatedAt: "desc" } },
      take: 8,
    });
    return rows.flatMap(({ creditName, creditUrl }) =>
      creditName ? [{ name: creditName, url: creditUrl }] : [],
    );
  }),

  /**
   * Delete media (and optionally the R2 file)
   */
  deleteMedia: adminProcedure
    .input(
      z.object({
        id: z.string(),
        deleteFile: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const media = await ctx.db.gigMedia.findUnique({
        where: { id: input.id },
      });

      if (!media) {
        throw new Error("Media not found");
      }

      // If deleting the file and there's a linked fileUpload, soft delete it
      if (input.deleteFile && media.fileUploadId) {
        await softDeleteFile({ id: media.fileUploadId });
      }

      // Delete the GigMedia record
      return ctx.db.gigMedia.delete({
        where: { id: input.id },
      });
    }),

  /**
   * Reorder media within a section
   * Accepts an array of media IDs in the desired order
   */
  reorderMedia: adminProcedure
    .input(
      z.object({
        gigId: z.string(),
        section: z.enum(["featured", "gallery"]),
        mediaIds: z.array(z.string()),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Update sort order for each media item
      await Promise.all(
        input.mediaIds.map((id, index) =>
          ctx.db.gigMedia.update({
            where: { id },
            data: { sortOrder: index },
          }),
        ),
      );

      // Return updated media for the gig
      const media = await ctx.db.gigMedia.findMany({
        where: { gigId: input.gigId },
        orderBy: [{ section: "asc" }, { sortOrder: "asc" }],
      });

      return enrichMediaWithFileUploads(ctx.db, media);
    }),

  /**
   * Move media between sections
   */
  moveMediaToSection: adminProcedure
    .input(
      z.object({
        mediaId: z.string(),
        targetSection: z.enum(["featured", "gallery"]),
        targetIndex: z.number().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const media = await ctx.db.gigMedia.findUnique({
        where: { id: input.mediaId },
      });

      if (!media) {
        throw new Error("Media not found");
      }

      // Get max sort order for target section
      const maxOrder = await ctx.db.gigMedia.aggregate({
        where: { gigId: media.gigId, section: input.targetSection },
        _max: { sortOrder: true },
      });

      const newSortOrder =
        input.targetIndex ?? (maxOrder._max.sortOrder ?? -1) + 1;

      // If inserting at specific index, shift existing items
      if (input.targetIndex !== undefined) {
        await ctx.db.gigMedia.updateMany({
          where: {
            gigId: media.gigId,
            section: input.targetSection,
            sortOrder: { gte: input.targetIndex },
          },
          data: {
            sortOrder: { increment: 1 },
          },
        });
      }

      const updatedMedia = await ctx.db.gigMedia.update({
        where: { id: input.mediaId },
        data: {
          section: input.targetSection,
          sortOrder: newSortOrder,
        },
      });

      const enriched = await enrichMediaWithFileUploads(ctx.db, [updatedMedia]);
      return enriched[0];
    }),

  /**
   * Get media for a gig with proper ordering
   * Cached endpoint for public display
   */
  getMedia: publicProcedure
    .input(z.object({ gigId: z.string() }))
    .query(async ({ ctx, input }) => {
      const isAdmin = await isAdminSession(ctx);
      const gig = await ctx.db.gig.findUnique({
        where: { id: input.gigId },
        select: { isTba: true, status: true },
      });

      const withheld =
        gig?.isTba === true || gig?.status !== GigStatus.PUBLISHED;
      if (withheld && !isAdmin) {
        return { featured: [], gallery: [], all: [] };
      }

      const media = await ctx.db.gigMedia.findMany({
        where: { gigId: input.gigId },
        orderBy: [
          { section: "asc" },
          { sortOrder: "asc" },
          { createdAt: "asc" },
        ],
      });

      const enrichedMedia = await enrichMediaWithFileUploads(ctx.db, media);

      // Filter out media with deleted files
      const validMedia = enrichedMedia.filter(
        (m) => !m.fileUpload || m.fileUpload.status === FileUploadStatus.OK,
      );

      return {
        featured: validMedia.filter((m) => m.section === "featured"),
        gallery: validMedia.filter((m) => m.section === "gallery"),
        all: validMedia,
      };
    }),

  /**
   * Get all available uploads that can be added to a gig
   * Returns file uploads with for="gig_media" that aren't already linked to this gig
   */
  getAvailableUploads: adminProcedure
    .input(z.object({ gigId: z.string() }))
    .query(async ({ ctx, input }) => {
      // Get all file upload IDs already linked to this gig
      const existingMedia = await ctx.db.gigMedia.findMany({
        where: { gigId: input.gigId },
        select: { fileUploadId: true },
      });

      const linkedFileIds = existingMedia
        .map((m) => m.fileUploadId)
        .filter((id): id is string => id !== null);

      // Get all file uploads that are images/videos and not already linked
      const availableUploads = await ctx.db.file_upload.findMany({
        where: {
          status: FileUploadStatus.OK,
          category: { in: ["IMAGE", "VIDEO"] },
          id: { notIn: linkedFileIds },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          url: true,
          name: true,
          mimeType: true,
          size: true,
          width: true,
          height: true,
          createdAt: true,
          category: true,
          userId: true,
        },
      });

      // Fetch user info
      const userIds = availableUploads
        .map((f) => f.userId)
        .filter((id): id is string => id !== null);

      const users =
        userIds.length > 0
          ? await ctx.db.user.findMany({
              where: { id: { in: userIds } },
              select: { id: true, name: true, email: true },
            })
          : [];

      const userMap = new Map(users.map((u) => [u.id, u]));

      return availableUploads.map((f) => ({
        ...f,
        uploadedBy: f.userId ? (userMap.get(f.userId) ?? null) : null,
      }));
    }),

  /**
   * Add an existing file upload to a gig as media
   */
  addExistingMedia: adminProcedure
    .input(
      z.object({
        gigId: z.string(),
        fileUploadId: z.string(),
        section: z.enum(["featured", "gallery"]).default("gallery"),
        /** Credit for whoever captured it, e.g. the one photographer of an upload batch. */
        credit: photoCreditSchema.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Get the file upload to determine type
      const fileUpload = await ctx.db.file_upload.findUnique({
        where: { id: input.fileUploadId },
      });

      if (!fileUpload) {
        throw new Error("File upload not found");
      }

      // Determine type from mimeType
      const type = fileUpload.mimeType.startsWith("video/") ? "video" : "photo";

      // Get max sort order for section
      const maxOrder = await ctx.db.gigMedia.aggregate({
        where: { gigId: input.gigId, section: input.section },
        _max: { sortOrder: true },
      });

      // Create the GigMedia record
      const media = await ctx.db.gigMedia.create({
        data: {
          gigId: input.gigId,
          type,
          section: input.section,
          sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
          fileUploadId: input.fileUploadId,
          ...input.credit,
        },
      });

      const enriched = await enrichMediaWithFileUploads(ctx.db, [media]);
      return enriched[0];
    }),

  // Poster management endpoints. `slot` picks the portrait poster or the
  // wide one; each keeps its own column and file bucket.

  setPosterFromUpload: adminProcedure
    .input(
      z.object({
        gigId: z.string(),
        fileUploadId: z.string(),
        slot: POSTER_SLOT.default("poster"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const gig = await ctx.db.gig.findUnique({
        where: { id: input.gigId },
        select: POSTER_COLUMNS,
      });
      if (!gig) throw new Error("Gig not found");

      const file = await ctx.db.file_upload.findUnique({
        where: { id: input.fileUploadId },
        select: { id: true, status: true, mimeType: true },
      });
      if (!file) throw new Error("File upload not found");
      if (file.status !== FileUploadStatus.OK)
        throw new Error("File is not available");
      if (!file.mimeType.startsWith("image/"))
        throw new Error("Poster must be an image");

      await ctx.db.gig.update({
        where: { id: input.gigId },
        data: posterSlotData(input.slot, input.fileUploadId),
      });

      const posterFileUpload = await getFileUploadInfoById(
        ctx.db,
        input.fileUploadId,
      );
      return { posterFileUpload };
    }),

  clearPoster: adminProcedure
    .input(
      z.object({
        gigId: z.string(),
        deleteFile: z.boolean().default(false),
        slot: POSTER_SLOT.default("poster"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const gig = await ctx.db.gig.findUnique({
        where: { id: input.gigId },
        select: POSTER_COLUMNS,
      });
      if (!gig) throw new Error("Gig not found");

      await ctx.db.gig.update({
        where: { id: input.gigId },
        data: posterSlotData(input.slot, null),
      });

      const previous = posterInSlot(gig, input.slot);
      if (input.deleteFile && previous) {
        await softDeleteFile({ id: previous });
      }

      return { ok: true };
    }),

  // Tag management endpoints
  assignTag: adminProcedure
    .input(
      z.object({
        gigId: z.string(),
        tagId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Check if relationship already exists
      const existing = await ctx.db.gigTagRelationship.findFirst({
        where: {
          gigId: input.gigId,
          gigTagId: input.tagId,
        },
      });

      if (existing) {
        return existing;
      }

      return ctx.db.gigTagRelationship.create({
        data: {
          gigId: input.gigId,
          gigTagId: input.tagId,
        },
      });
    }),

  removeTag: adminProcedure
    .input(
      z.object({
        gigId: z.string(),
        tagId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const relationship = await ctx.db.gigTagRelationship.findFirst({
        where: {
          gigId: input.gigId,
          gigTagId: input.tagId,
        },
      });

      if (!relationship) {
        throw new Error("Tag relationship not found");
      }

      return ctx.db.gigTagRelationship.delete({
        where: { id: relationship.id },
      });
    }),
});
