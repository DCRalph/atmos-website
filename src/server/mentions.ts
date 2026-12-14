import "server-only";

import type { PrismaClient } from "~Prisma/client";
import { collectMentions, mapMentions } from "~/lib/lexical-mentions";
import { venueMapsUrl } from "~/lib/venue";

/**
 * A stored description with its artist and venue tags brought up to date:
 * current names, and links to a published artist profile or the venue on a
 * map. A tag whose artist is unpublished or deleted keeps its name and loses
 * its link.
 */
export async function resolveMentions<T>(
  db: Pick<PrismaClient, "artistProfile" | "venue">,
  state: T,
): Promise<T> {
  const mentions = collectMentions(state);
  if (mentions.length === 0) return state;

  const idsOf = (kind: "artist" | "venue") => [
    ...new Set(mentions.filter((m) => m.kind === kind).map((m) => m.id)),
  ];
  const [artists, venues] = await Promise.all([
    db.artistProfile.findMany({
      where: { id: { in: idsOf("artist") } },
      select: { id: true, displayName: true, handle: true, isPublished: true },
    }),
    db.venue.findMany({
      where: { id: { in: idsOf("venue") } },
      select: { id: true, name: true, address: true },
    }),
  ]);

  const targets = new Map<string, { label: string; href: string | null }>([
    ...artists.map(
      (a) =>
        [
          `artist:${a.id}`,
          {
            label: a.displayName,
            href: a.isPublished ? `/@${a.handle}` : null,
          },
        ] as const,
    ),
    ...venues.map(
      (v) =>
        [`venue:${v.id}`, { label: v.name, href: venueMapsUrl(v) }] as const,
    ),
  ]);

  return mapMentions(state, (mention) => ({
    ...mention,
    ...(targets.get(`${mention.kind}:${mention.id}`) ?? { href: null }),
  }));
}
