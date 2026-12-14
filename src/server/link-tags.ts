import "server-only";

import type { PrismaClient } from "~Prisma/client";
import { collectTags, mapTags, type TagKind } from "~/lib/link-tags";
import { venueMapsUrl } from "~/lib/venue";

/**
 * A stored description with its artist and venue tags pointing where they
 * should now: a published artist's profile, or the venue on a map. A tag whose
 * artist is unpublished, or whose artist or venue is gone, becomes plain text.
 */
export async function resolveLinkTags<T>(
  db: Pick<PrismaClient, "artistProfile" | "venue">,
  state: T,
): Promise<T> {
  const tags = collectTags(state);
  if (tags.length === 0) return state;

  const idsOf = (kind: TagKind) => [
    ...new Set(tags.filter((t) => t.kind === kind).map((t) => t.id)),
  ];
  const [artists, venues] = await Promise.all([
    db.artistProfile.findMany({
      where: { id: { in: idsOf("artist") }, isPublished: true },
      select: { id: true, handle: true },
    }),
    db.venue.findMany({
      where: { id: { in: idsOf("venue") } },
      select: { id: true, name: true, address: true },
    }),
  ]);

  const hrefs = new Map<string, string>([
    ...artists.map((a) => [`artist:${a.id}`, `/@${a.handle}`] as const),
    ...venues.map((v) => [`venue:${v.id}`, venueMapsUrl(v)] as const),
  ]);

  return mapTags(state, (tag) => hrefs.get(`${tag.kind}:${tag.id}`) ?? null);
}
