"use client";

import { useState } from "react";
import { toast } from "sonner";
import { api } from "~/trpc/react";
import { useDebouncedValue } from "~/hooks/use-debounced-value";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

export type TaggedArtist = {
  id: string;
  handle: string;
  displayName: string;
  isPublished: boolean;
};

/** Everyone on a gig's run sheet, once each: the artists offered first for tagging. */
export function lineUpArtists(
  scheduleItems: readonly { artists: { artistProfile: TaggedArtist }[] }[],
): TaggedArtist[] {
  const byId = new Map<string, TaggedArtist>();
  for (const row of scheduleItems) {
    for (const { artistProfile } of row.artists) {
      byId.set(artistProfile.id, artistProfile);
    }
  }
  return [...byId.values()];
}

type TaggableMedia = {
  id: string;
  artists: { artistProfile: TaggedArtist }[];
};

/**
 * Tags artists on every media row given. Each artist's box shows whether all,
 * some or none of them have the tag, and a click tags or untags them all. The
 * gig's lineup comes first; search finds anyone else. Saves per click.
 */
export function ArtistTagDialog({
  media,
  lineUp,
  onClose,
}: {
  /** Null closes the dialog. Pass live rows so the boxes follow each save. */
  media: TaggableMedia[] | null;
  lineUp: TaggedArtist[];
  onClose: () => void;
}) {
  return (
    <Dialog open={media !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {media && (
          <ArtistTagForm media={media} lineUp={lineUp} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ArtistTagForm({
  media,
  lineUp,
  onClose,
}: {
  media: TaggableMedia[];
  lineUp: TaggedArtist[];
  onClose: () => void;
}) {
  // Artists picked from search this session, kept listed after their tag.
  const [picked, setPicked] = useState<TaggedArtist[]>([]);
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query).trim();
  const results = api.artistProfiles.listAll.useQuery(
    { search },
    { enabled: search.length > 0 },
  );
  const utils = api.useUtils();
  const setTag = api.gigs.setMediaArtist.useMutation({
    // Both gallery editors read `getForEditor`. Staying pending until it has
    // refetched keeps the boxes locked, so a quick second click can't act on
    // stale rows.
    onSuccess: () => utils.gigs.getForEditor.invalidate(),
    onError: (error) => toast.error(error.message),
  });

  const listed = new Map<string, TaggedArtist>();
  for (const artist of [
    ...lineUp,
    ...media.flatMap((m) => m.artists.map((a) => a.artistProfile)),
    ...picked,
  ]) {
    listed.set(artist.id, artist);
  }
  const taggedCount = (id: string) =>
    media.filter((m) => m.artists.some((a) => a.artistProfile.id === id))
      .length;
  const tag = (artistProfileId: string, tagged: boolean) =>
    setTag.mutate({
      mediaIds: media.map((m) => m.id),
      artistProfileId,
      tagged,
    });

  const count = media.length === 1 ? "this photo" : `${media.length} photos`;
  const matches = (results.data ?? [])
    .filter((profile) => !listed.has(profile.id))
    .slice(0, 6);

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Tag artists</DialogTitle>
        <DialogDescription>
          On {count}. Tagged artists are named in the gig page&apos;s viewer.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1">
        {[...listed.values()].map((artist) => {
          const n = taggedCount(artist.id);
          const all = n === media.length;
          return (
            <label
              key={artist.id}
              className="hover:bg-accent/40 flex cursor-pointer items-center gap-3 rounded-md px-2 py-2"
            >
              <Checkbox
                checked={all ? true : n > 0 ? "indeterminate" : false}
                disabled={setTag.isPending}
                onCheckedChange={() => tag(artist.id, !all)}
              />
              <span className="min-w-0 flex-1 truncate text-sm">
                {artist.displayName}
              </span>
              {n > 0 && !all && (
                <span className="text-muted-foreground text-xs tabular-nums">
                  {n} of {media.length}
                </span>
              )}
            </label>
          );
        })}
        {listed.size === 0 && (
          <p className="text-muted-foreground px-2 text-sm">
            No lineup yet. Search for an artist below.
          </p>
        )}
      </div>
      <div className="space-y-1">
        <Input
          value={query}
          placeholder="Search other artists…"
          aria-label="Search other artists"
          onChange={(e) => setQuery(e.target.value)}
        />
        {matches.map((profile) => (
          <button
            key={profile.id}
            type="button"
            disabled={setTag.isPending}
            className="hover:bg-accent/40 flex w-full items-center rounded-md px-2 py-2 text-left text-sm disabled:opacity-50"
            onClick={() => {
              setPicked((prev) => [...prev, profile]);
              setQuery("");
              tag(profile.id, true);
            }}
          >
            {profile.displayName}
            <span className="text-muted-foreground ml-2 text-xs">
              @{profile.handle}
            </span>
          </button>
        ))}
      </div>
      <DialogFooter>
        <Button type="button" onClick={onClose}>
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}
